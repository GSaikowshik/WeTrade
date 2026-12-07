"""NSE India unofficial public website API adapter."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
import json
import logging
import time
from typing import Any, Callable, Optional
from urllib.parse import quote_plus, urlparse

import httpx

from market_data.base import (
    AssetInfo,
    Bar,
    Interval,
    MarketDataProvider,
    MarketStatus,
    Quote,
)
from market_data.cache import TTLCache
from market_data.config import MarketDataConfig, load_config
from market_data.exceptions import InvalidRequestError, ProviderBlockedError, ProviderError
from market_data.http_client import AsyncRateLimiter, DEFAULT_USER_AGENT
from market_data.market_hours import (
    IST,
    classify_quote_status,
    ensure_utc,
    is_nse_market_open,
    next_nse_open_utc,
)

logger = logging.getLogger(__name__)

NSE_HOME_URL = "https://www.nseindia.com"


def _parse_nse_ist_timestamp(raw: Optional[str], fallback_utc: datetime) -> datetime:
    if not raw or not isinstance(raw, str):
        return fallback_utc
    cleaned = raw.strip()
    for fmt in (
        "%d-%b-%Y %H:%M:%S",
        "%d-%b-%Y %H:%M",
        "%d-%m-%Y %H:%M:%S",
        "%d-%b-%Y",
    ):
        try:
            naive = datetime.strptime(cleaned, fmt)
            return naive.replace(tzinfo=IST).astimezone(timezone.utc)
        except ValueError:
            continue
    return fallback_utc


def _to_decimal(val: Any) -> Optional[Decimal]:
    if val is None or val == "" or val == "-":
        return None
    if isinstance(val, Decimal):
        return val
    return Decimal(str(val).replace(",", ""))


class NseProvider(MarketDataProvider):
    """
    Fallback provider using NSE India's unofficial public website APIs.

    Maintains a session cookie jar (bootstrapped via GET https://www.nseindia.com,
    following redirects to www.nseindia.in), refreshes on 401/403, and enters a
    5-minute unhealthy cooldown whenever blocked by Akamai/cloud IP filters.
    """

    name = "nse_india"

    def __init__(
        self,
        config: Optional[MarketDataConfig] = None,
        client: Optional[httpx.AsyncClient] = None,
        cache: Optional[TTLCache[Any]] = None,
        clock: Callable[[], float] = time.monotonic,
        now_fn: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    ):
        self.config = config or load_config()
        self._external_client = client
        self._owned_client: Optional[httpx.AsyncClient] = None
        self._base_origin: str = NSE_HOME_URL
        self._session_ready: bool = False
        self._unhealthy_until: Optional[float] = None
        self._clock = clock
        self._now_fn = now_fn
        self.cache = cache or TTLCache[Any](clock=clock)
        self._rate_limiter = AsyncRateLimiter(
            max_per_sec=self.config.rate_limit_per_sec,
            clock=clock,
        )

    def _is_healthy(self) -> bool:
        if self._unhealthy_until is None:
            return True
        if self._clock() >= self._unhealthy_until:
            self._unhealthy_until = None
            return True
        return False

    def _mark_unhealthy(self, reason: str) -> None:
        self._unhealthy_until = self._clock() + self.config.nse_unhealthy_cooldown_seconds
        self._session_ready = False
        logger.warning(
            "Marking %s unhealthy for %.0fs: %s",
            self.name,
            self.config.nse_unhealthy_cooldown_seconds,
            reason,
        )

    async def _get_client(self) -> httpx.AsyncClient:
        if self._external_client is not None:
            return self._external_client
        if self._owned_client is None or self._owned_client.is_closed:
            self._owned_client = httpx.AsyncClient(
                timeout=self.config.request_timeout_seconds,
                follow_redirects=True,
                headers={
                    "User-Agent": DEFAULT_USER_AGENT,
                    "Accept-Language": "en-US,en;q=0.9",
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                },
            )
        return self._owned_client

    async def _refresh_session(self) -> None:
        client = await self._get_client()
        await self._rate_limiter.acquire()
        try:
            resp = await client.get(
                NSE_HOME_URL,
                headers={
                    "User-Agent": DEFAULT_USER_AGENT,
                    "Accept-Language": "en-US,en;q=0.9",
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                },
                follow_redirects=True,
            )
            if resp.status_code in (401, 403):
                raise ProviderBlockedError(f"NSE homepage blocked with HTTP {resp.status_code}")
            parsed = urlparse(str(resp.url))
            if parsed.scheme and parsed.netloc:
                self._base_origin = f"{parsed.scheme}://{parsed.netloc}"
            self._session_ready = True
        except ProviderBlockedError:
            raise
        except (httpx.TimeoutException, httpx.RequestError) as exc:
            raise ProviderError(f"NSE session initialization failed: {exc}") from exc

    async def _get_json(self, path: str) -> tuple[dict[str, Any], datetime]:
        if not self._is_healthy():
            raise ProviderBlockedError("NseProvider is currently in unhealthy cooldown window.")

        if not self._session_ready:
            try:
                await self._refresh_session()
            except ProviderBlockedError as exc:
                self._mark_unhealthy(str(exc))
                raise

        client = await self._get_client()
        for attempt in range(2):
            url = f"{self._base_origin}{path}"
            await self._rate_limiter.acquire()
            try:
                resp = await client.get(
                    url,
                    headers={
                        "User-Agent": DEFAULT_USER_AGENT,
                        "Accept-Language": "en-US,en;q=0.9",
                        "Accept": "application/json,text/plain,*/*",
                        "Referer": f"{self._base_origin}/",
                    },
                    follow_redirects=True,
                )
            except (httpx.TimeoutException, httpx.RequestError) as exc:
                raise ProviderError(f"NSE request failed for {path}: {exc}") from exc

            received_at = ensure_utc(self._now_fn())
            if resp.status_code in (401, 403) or "/not-found" in str(resp.url):
                if attempt == 0:
                    try:
                        await self._refresh_session()
                        continue
                    except ProviderBlockedError as exc:
                        self._mark_unhealthy(str(exc))
                        raise
                msg = f"NSE blocked or redirected {path} (HTTP {resp.status_code}, url={resp.url})"
                self._mark_unhealthy(msg)
                raise ProviderBlockedError(msg)

            if resp.status_code != 200:
                raise ProviderError(f"NSE returned HTTP {resp.status_code} for {path}")

            try:
                data = json.loads(resp.text, parse_float=Decimal)
            except json.JSONDecodeError as exc:
                msg = f"NSE returned non-JSON body for {path}"
                self._mark_unhealthy(msg)
                raise ProviderBlockedError(msg) from exc

            return data, received_at

        raise ProviderBlockedError(f"NSE failed after session refresh for {path}")

    async def search(self, query: str) -> list[AssetInfo]:
        clean = query.strip().upper()
        if not clean:
            raise InvalidRequestError("Search query cannot be empty.")

        data, received_at = await self._get_json(
            f"/api/equity-stockIndices?index={quote_plus('NIFTY 50')}"
        )
        rows = data.get("data") or []
        out: list[AssetInfo] = []
        for row in rows:
            sym = str(row.get("symbol") or "").upper()
            meta = row.get("meta") or {}
            name = str(meta.get("companyName") or sym)
            if clean in sym or clean in name.upper():
                observed = _parse_nse_ist_timestamp(row.get("lastUpdateTime"), received_at)
                out.append(
                    AssetInfo(
                        symbol=sym,
                        name=name,
                        exchange="NSE",
                        currency="INR",
                        instrument_type="EQUITY",
                        source=self.name,
                        data_status=classify_quote_status(observed, received_at),
                        observed_at=observed,
                        received_at=received_at,
                    )
                )
        return out

    async def get_quote(self, symbol: str, exchange: str = "NSE") -> Quote:
        norm_ex = exchange.strip().upper()
        if norm_ex not in {"NSE", "NSI"}:
            raise ProviderError(f"NseProvider only supports NSE symbols (got exchange={exchange})")

        clean = symbol.strip().upper()
        if clean.endswith(".NS"):
            clean = clean[:-3]
        if not clean:
            raise InvalidRequestError("Symbol cannot be empty.")

        cache_key = f"nse:quote:{clean}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        # Index quotes come from equity-stockIndices; equities from quote-equity
        if clean in {"^NSEI", "NIFTY 50", "NIFTY50"}:
            data, received_at = await self._get_json(
                f"/api/equity-stockIndices?index={quote_plus('NIFTY 50')}"
            )
            rows = data.get("data") or []
            if not rows:
                raise ProviderError("NSE NIFTY 50 index payload missing data rows.")
            row = rows[0]
            price = _to_decimal(row.get("lastPrice"))
            if price is None:
                raise ProviderError("NSE NIFTY 50 index missing lastPrice.")
            observed_at = _parse_nse_ist_timestamp(
                data.get("timestamp") or row.get("lastUpdateTime"),
                received_at,
            )
            quote = Quote(
                symbol="^NSEI",
                exchange="NSE",
                currency="INR",
                price=price,
                previous_close=_to_decimal(row.get("previousClose")),
                change=_to_decimal(row.get("change")),
                change_percent=_to_decimal(row.get("pChange")),
                open=_to_decimal(row.get("open")),
                high=_to_decimal(row.get("dayHigh")),
                low=_to_decimal(row.get("dayLow")),
                volume=int(row["totalTradedVolume"]) if row.get("totalTradedVolume") is not None else None,
                source=self.name,
                data_status=classify_quote_status(observed_at, received_at),
                observed_at=observed_at,
                received_at=received_at,
            )
            await self.cache.set(cache_key, quote, ttl_seconds=self.config.quote_cache_ttl_seconds)
            return quote

        data, received_at = await self._get_json(f"/api/quote-equity?symbol={quote_plus(clean)}")
        price_info = data.get("priceInfo") or {}
        metadata = data.get("metadata") or {}
        intraday = price_info.get("intraDayHighLow") or {}

        price = _to_decimal(price_info.get("lastPrice"))
        if price is None or price <= 0:
            raise ProviderError(f"NSE quote-equity returned invalid price for {clean}")

        observed_at = _parse_nse_ist_timestamp(metadata.get("lastUpdateTime"), received_at)
        proves_live = is_nse_market_open(received_at) and (received_at - observed_at).total_seconds() <= 15

        quote = Quote(
            symbol=clean,
            exchange="NSE",
            currency="INR",
            price=price,
            previous_close=_to_decimal(price_info.get("previousClose")),
            change=_to_decimal(price_info.get("change")),
            change_percent=_to_decimal(price_info.get("pChange")),
            open=_to_decimal(price_info.get("open")),
            high=_to_decimal(intraday.get("max")),
            low=_to_decimal(intraday.get("min")),
            volume=None,
            source=self.name,
            data_status=classify_quote_status(
                observed_at_utc=observed_at,
                now_utc=received_at,
                proves_live_freshness=proves_live,
            ),
            observed_at=observed_at,
            received_at=received_at,
        )
        await self.cache.set(cache_key, quote, ttl_seconds=self.config.quote_cache_ttl_seconds)
        return quote

    async def get_bars(
        self,
        symbol: str,
        exchange: str = "NSE",
        interval: Interval = "1m",
        range_: str = "1d",
    ) -> list[Bar]:
        raise ProviderError("NseProvider does not support historical OHLCV bar series.")

    async def get_market_status(self) -> MarketStatus:
        cache_key = "nse:market_status"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        data, received_at = await self._get_json("/api/marketStatus")
        states = data.get("marketState") or []
        cap_market = next(
            (s for s in states if str(s.get("market") or "").lower() == "capital market"),
            None,
        )
        if not cap_market:
            raise ProviderError("NSE /api/marketStatus payload missing Capital Market entry.")

        raw_status = str(cap_market.get("marketStatus") or "").strip().lower()
        is_open = raw_status == "open" and is_nse_market_open(received_at)
        observed_at = _parse_nse_ist_timestamp(cap_market.get("tradeDate"), received_at)
        message = str(cap_market.get("marketStatusMessage") or "")

        status = MarketStatus(
            exchange="NSE",
            is_open=is_open,
            session="open" if is_open else "closed",
            as_of=observed_at,
            next_open=None if is_open else next_nse_open_utc(received_at),
            message=message,
            source=self.name,
            data_status="delayed" if is_open else "historical",
            observed_at=observed_at,
            received_at=received_at,
        )
        await self.cache.set(cache_key, status, ttl_seconds=self.config.quote_cache_ttl_seconds)
        return status

    async def aclose(self) -> None:
        if self._owned_client is not None and not self._owned_client.is_closed:
            await self._owned_client.aclose()
