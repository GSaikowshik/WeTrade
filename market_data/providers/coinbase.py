"""Coinbase Exchange public REST API adapter (USD/native quote pairs)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
import re
import time
from typing import Any, Callable, Optional

from market_data.base import (
    AssetInfo,
    Bar,
    CRYPTO_INTERVALS,
    Interval,
    MarketDataProvider,
    MarketStatus,
    Quote,
    classify_crypto_ticker_status,
    parse_crypto_pair,
)
from market_data.cache import TTLCache
from market_data.config import MarketDataConfig, load_config
from market_data.exceptions import (
    InvalidRequestError,
    ProviderBlockedError,
    ProviderError,
    ProviderRateLimitError,
)
from market_data.http_client import ProviderHealthTracker, ResilientHttpClient
from market_data.market_hours import ensure_utc, epoch_to_utc

COINBASE_BASE_URL = "https://api.exchange.coinbase.com"

COINBASE_GRANULARITY: dict[str, int] = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "1h": 3600,
    "1d": 86400,
}

_RANGE_RE = re.compile(r"^(\d+)(m|h|d|wk|mo|y)$", re.IGNORECASE)


def _range_to_timedelta(range_: str) -> timedelta:
    m = _RANGE_RE.match(range_.strip().lower())
    if not m:
        raise InvalidRequestError(f"Unsupported range '{range_}'.")
    qty = int(m.group(1))
    unit = m.group(2).lower()
    if qty <= 0:
        raise InvalidRequestError(f"Range '{range_}' must be positive.")
    if unit == "m":
        return timedelta(minutes=qty)
    if unit == "h":
        return timedelta(hours=qty)
    if unit == "d":
        return timedelta(days=qty)
    if unit == "wk":
        return timedelta(weeks=qty)
    if unit == "mo":
        return timedelta(days=qty * 30)
    return timedelta(days=qty * 365)


def _dec(val: Any) -> Decimal:
    return val if isinstance(val, Decimal) else Decimal(str(val))


def _opt_dec(val: Any) -> Optional[Decimal]:
    if val is None or val == "":
        return None
    return _dec(val)


def _parse_iso_utc(raw: Optional[str], fallback: datetime) -> datetime:
    if not raw:
        return fallback
    try:
        return ensure_utc(datetime.fromisoformat(raw.replace("Z", "+00:00")))
    except ValueError:
        return fallback


class CoinbaseProvider(MarketDataProvider):
    """
    Fallback crypto provider backed by Coinbase Exchange public API.

    When a USDT pair (e.g. 'BTC-USDT') falls through to Coinbase, it maps to
    Coinbase's USD pair ('BTC-USD') and labels `quote_currency='USD'` without
    converting or conflating USD with USDT.
    """

    name = "coinbase"
    exchange = "coinbase"

    def __init__(
        self,
        config: Optional[MarketDataConfig] = None,
        http_client: Optional[ResilientHttpClient] = None,
        cache: Optional[TTLCache[Any]] = None,
        clock: Callable[[], float] = time.monotonic,
        now_fn: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    ):
        self.config = config or load_config()
        self.http = http_client or ResilientHttpClient(
            source_name=self.name,
            timeout_seconds=self.config.request_timeout_seconds,
            max_retries=self.config.max_retries,
            rate_limit_per_sec=self.config.rate_limit_per_sec,
            clock=clock,
        )
        self.cache = cache or TTLCache[Any](clock=clock)
        self.health = ProviderHealthTracker(source_name=self.name, clock=clock)
        self._now_fn = now_fn

    def _map_pair(self, symbol: str) -> tuple[str, str, str]:
        base, req_quote = parse_crypto_pair(symbol)
        # Map USDT fallback pairs explicitly to USD pairs and label quote_currency='USD'
        quote_curr = "USD" if req_quote == "USDT" else req_quote
        return f"{base}-{quote_curr}", base, quote_curr

    async def _request_json(
        self,
        path: str,
        params: Optional[dict[str, Any]] = None,
    ) -> tuple[Any, datetime]:
        self.health.ensure_healthy()
        url = f"{COINBASE_BASE_URL}{path}"
        try:
            resp = await self.http.get(url, params=params)
            received_at = ensure_utc(self._now_fn())
            return json.loads(resp.text, parse_float=Decimal), received_at
        except ProviderRateLimitError as exc:
            self.health.mark_unhealthy(exc.retry_after, str(exc))
            raise
        except ProviderBlockedError as exc:
            self.health.mark_unhealthy(self.config.geo_block_cooldown_seconds, str(exc))
            raise
        except (ProviderError, json.JSONDecodeError) as exc:
            raise ProviderError(f"Coinbase request failed for {path}: {exc}") from exc

    async def _get_products(self) -> list[AssetInfo]:
        cache_key = "coinbase:products"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        payload, received_at = await self._request_json("/products")
        if not isinstance(payload, list):
            raise ProviderError("Malformed Coinbase /products response")

        out: list[AssetInfo] = []
        for p in payload:
            if str(p.get("status") or "").lower() != "online":
                continue
            if p.get("trading_disabled"):
                continue
            base = str(p.get("base_currency") or "").upper()
            quote = str(p.get("quote_currency") or "").upper()
            pid = str(p.get("id") or f"{base}-{quote}").upper()
            if not base or not quote:
                continue
            out.append(
                AssetInfo(
                    symbol=pid,
                    name=str(p.get("display_name") or f"{base}/{quote}"),
                    exchange=self.exchange,
                    market="crypto",
                    base_asset=base,
                    quote_currency=quote,
                    currency=quote,
                    instrument_type="CRYPTO",
                    price_tick_size=_opt_dec(p.get("quote_increment")),
                    qty_step_size=_opt_dec(p.get("base_increment")),
                    source=self.name,
                    data_status="delayed",
                    observed_at=received_at,
                    received_at=received_at,
                )
            )

        await self.cache.set(cache_key, out, ttl_seconds=3600.0)
        return out

    async def search(self, query: str) -> list[AssetInfo]:
        clean = query.strip().upper()
        if not clean:
            raise InvalidRequestError("Search query cannot be empty.")
        products = await self._get_products()
        return [
            p
            for p in products
            if clean in p.symbol or (p.base_asset and clean in p.base_asset)
        ]

    async def get_quote(self, symbol: str, exchange: str = "coinbase") -> Quote:
        product_id, base, quote_curr = self._map_pair(symbol)
        cache_key = f"coinbase:quote:{product_id}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        payload, received_at = await self._request_json(f"/products/{product_id}/ticker")
        if not isinstance(payload, dict) or "price" not in payload:
            raise ProviderError(f"Malformed Coinbase ticker response for {product_id}")

        price = _dec(payload["price"])
        if price <= 0:
            raise ProviderError(f"Coinbase returned non-positive price for {product_id}")

        observed_at = _parse_iso_utc(payload.get("time"), received_at)
        quote = Quote(
            symbol=product_id,
            exchange=self.exchange,
            market="crypto",
            base_asset=base,
            quote_currency=quote_curr,
            currency=quote_curr,
            price=price,
            bid=_opt_dec(payload.get("bid")),
            ask=_opt_dec(payload.get("ask")),
            volume=_opt_dec(payload.get("volume")),
            source=self.name,
            data_status=classify_crypto_ticker_status(
                observed_at_utc=observed_at,
                now_utc=received_at,
                is_exchange_direct=True,
            ),
            observed_at=observed_at,
            received_at=received_at,
        )
        await self.cache.set(cache_key, quote, ttl_seconds=self.config.quote_cache_ttl_seconds)
        return quote

    async def get_bars(
        self,
        symbol: str,
        exchange: str = "coinbase",
        interval: Interval = "1m",
        range_: str = "1d",
    ) -> list[Bar]:
        if interval not in CRYPTO_INTERVALS and interval != "60m":
            raise InvalidRequestError(f"Unsupported crypto interval '{interval}'.")
        norm_interval = "1h" if interval == "60m" else interval
        if norm_interval not in COINBASE_GRANULARITY:
            raise ProviderError(
                f"CoinbaseProvider does not support interval '{interval}'. Supported: {', '.join(COINBASE_GRANULARITY.keys())}."
            )

        granularity = COINBASE_GRANULARITY[norm_interval]
        product_id, _, _ = self._map_pair(symbol)

        cache_key = f"coinbase:bars:{product_id}:{granularity}:{range_.lower()}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        delta = _range_to_timedelta(range_)
        now_utc = ensure_utc(self._now_fn())
        window_start = now_utc - delta
        max_window_span = timedelta(seconds=granularity * 299)

        all_rows: list[list[Any]] = []
        cursor_end = now_utc
        received_at = now_utc
        pages = 0

        # Max 300 candles per Coinbase call; page using start/end ISO params
        while cursor_end > window_start and pages < 5:
            pages += 1
            cursor_start = max(window_start, cursor_end - max_window_span)
            params = {
                "granularity": granularity,
                "start": cursor_start.isoformat(),
                "end": cursor_end.isoformat(),
            }
            rows, received_at = await self._request_json(
                f"/products/{product_id}/candles",
                params=params,
            )
            if not isinstance(rows, list) or not rows:
                break
            all_rows.extend(rows)
            cursor_end = cursor_start - timedelta(seconds=granularity)

        # Coinbase row order: [time(s), low, high, open, close, volume], newest-first
        bars_by_ts: dict[int, Bar] = {}
        for row in all_rows:
            if not isinstance(row, list) or len(row) < 6:
                continue
            ts_sec = int(row[0])
            if ts_sec in bars_by_ts:
                continue
            bar_time = epoch_to_utc(ts_sec)
            close_time = bar_time + timedelta(seconds=granularity)
            is_closed = close_time <= received_at

            bars_by_ts[ts_sec] = Bar(
                time=bar_time,
                low=_dec(row[1]),
                high=_dec(row[2]),
                open=_dec(row[3]),
                close=_dec(row[4]),
                volume=_dec(row[5]),
                exchange=self.exchange,
                is_closed=is_closed,
                source=self.name,
                data_status="historical" if is_closed else "delayed",
                observed_at=close_time if is_closed else received_at,
                received_at=received_at,
            )

        bars = [bars_by_ts[k] for k in sorted(bars_by_ts.keys())]
        ttl = (
            self.config.daily_bars_cache_ttl_seconds
            if norm_interval == "1d"
            else self.config.intraday_bars_cache_ttl_seconds
        )
        await self.cache.set(cache_key, bars, ttl_seconds=ttl)
        return bars

    async def get_market_status(self) -> MarketStatus:
        now_utc = ensure_utc(self._now_fn())
        return MarketStatus(
            exchange=self.exchange,
            market="crypto",
            is_open=True,
            session="24_7",
            as_of=now_utc,
            next_open=None,
            message="Cryptocurrency markets trade 24/7 with no session calendar.",
            source=self.name,
            data_status="live",
            observed_at=now_utc,
            received_at=now_utc,
        )
