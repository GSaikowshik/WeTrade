"""Kraken public REST API adapter with bidirectional XBT/BTC and XDG/DOGE mapping."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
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

KRAKEN_BASE_URL = "https://api.kraken.com"

KRAKEN_INTERVAL_MINUTES: dict[str, int] = {
    "1m": 1,
    "5m": 5,
    "15m": 15,
    "30m": 30,
    "1h": 60,
    "60m": 60,
    "4h": 240,
    "1d": 1440,
}

_TO_KRAKEN_ASSET = {
    "BTC": "XBT",
    "DOGE": "XDG",
}

_FROM_KRAKEN_ASSET = {
    "XBT": "BTC",
    "XXBT": "BTC",
    "XDG": "DOGE",
    "XXDG": "DOGE",
    "XETH": "ETH",
    "XXRP": "XRP",
    "ZUSD": "USD",
    "ZEUR": "EUR",
    "ZGBP": "GBP",
}


def to_kraken_pair(symbol: str) -> tuple[str, str, str, str]:
    """
    Maps canonical crypto symbol (e.g. 'BTC-USDT' or 'BTC-USD') to Kraken's
    native pair ('XBTUSD'), returning (kraken_pair, canonical_usd_symbol, base, quote_usd).
    """
    base, req_quote = parse_crypto_pair(symbol)
    quote_curr = "USD" if req_quote == "USDT" else req_quote
    k_base = _TO_KRAKEN_ASSET.get(base, base)
    return f"{k_base}{quote_curr}", f"{base}-{quote_curr}", base, quote_curr


def normalize_kraken_asset(code: str) -> str:
    upper = code.strip().upper()
    return _FROM_KRAKEN_ASSET.get(upper, upper)


def _dec(val: Any) -> Decimal:
    return val if isinstance(val, Decimal) else Decimal(str(val))


def _opt_dec(val: Any) -> Optional[Decimal]:
    if val is None or val == "":
        return None
    return _dec(val)


class KrakenProvider(MarketDataProvider):
    """Fallback crypto provider backed by Kraken's public REST API."""

    name = "kraken"
    exchange = "kraken"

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

    async def _request_json(
        self,
        path: str,
        params: Optional[dict[str, Any]] = None,
    ) -> tuple[dict[str, Any], datetime]:
        self.health.ensure_healthy()
        url = f"{KRAKEN_BASE_URL}{path}"
        try:
            resp = await self.http.get(url, params=params)
            received_at = ensure_utc(self._now_fn())
            payload = json.loads(resp.text, parse_float=Decimal)
            errors = payload.get("error") or []
            if errors:
                raise ProviderError(f"Kraken API error for {path}: {errors}")
            result = payload.get("result")
            if not isinstance(result, dict):
                raise ProviderError(f"Kraken returned invalid result for {path}")
            return result, received_at
        except ProviderRateLimitError as exc:
            self.health.mark_unhealthy(exc.retry_after, str(exc))
            raise
        except ProviderBlockedError as exc:
            self.health.mark_unhealthy(self.config.geo_block_cooldown_seconds, str(exc))
            raise
        except (ProviderError, json.JSONDecodeError) as exc:
            raise ProviderError(f"Kraken request failed for {path}: {exc}") from exc

    @staticmethod
    def _first_non_last_key(result: dict[str, Any]) -> str:
        for k in result.keys():
            if k != "last":
                return k
        raise ProviderError("Kraken response contained no data keys besides 'last'.")

    async def _get_asset_pairs(self) -> list[AssetInfo]:
        cache_key = "kraken:assetPairs"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        result, received_at = await self._request_json("/0/public/AssetPairs")
        out: list[AssetInfo] = []
        for _, info in result.items():
            if str(info.get("status") or "online").lower() != "online":
                continue
            base = normalize_kraken_asset(str(info.get("base") or ""))
            quote = normalize_kraken_asset(str(info.get("quote") or ""))
            if not base or not quote:
                continue
            canonical = f"{base}-{quote}"
            tick = _opt_dec(info.get("tick_size"))
            if tick is None and info.get("pair_decimals") is not None:
                tick = Decimal("1") / (Decimal("10") ** int(info["pair_decimals"]))
            step = _opt_dec(info.get("ordermin"))
            if step is None and info.get("lot_decimals") is not None:
                step = Decimal("1") / (Decimal("10") ** int(info["lot_decimals"]))

            out.append(
                AssetInfo(
                    symbol=canonical,
                    name=f"{base}/{quote}",
                    exchange=self.exchange,
                    market="crypto",
                    base_asset=base,
                    quote_currency=quote,
                    currency=quote,
                    instrument_type="CRYPTO",
                    price_tick_size=tick,
                    qty_step_size=step,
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
        # Also allow searching by Kraken alias 'XBT' -> 'BTC'
        mapped_query = "BTC" if clean == "XBT" else clean
        pairs = await self._get_asset_pairs()
        return [
            p
            for p in pairs
            if mapped_query in p.symbol
            or clean in p.symbol
            or (p.base_asset and mapped_query in p.base_asset)
        ]

    async def get_quote(self, symbol: str, exchange: str = "kraken") -> Quote:
        kraken_pair, canonical, base, quote_curr = to_kraken_pair(symbol)
        cache_key = f"kraken:quote:{kraken_pair}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        result, received_at = await self._request_json(
            "/0/public/Ticker",
            params={"pair": kraken_pair},
        )
        pair_key = self._first_non_last_key(result)
        t = result[pair_key]
        price = _dec(t["c"][0])
        if price <= 0:
            raise ProviderError(f"Kraken returned non-positive price for {kraken_pair}")

        open_p = _opt_dec(t.get("o"))
        change = (price - open_p) if open_p is not None else None
        change_pct = (
            ((change / open_p) * Decimal("100")).quantize(Decimal("0.001"))
            if open_p and open_p > 0 and change is not None
            else None
        )

        # Kraken Ticker does not emit a per-trade timestamp, so treat REST snapshot as 'delayed'
        quote = Quote(
            symbol=canonical,
            exchange=self.exchange,
            market="crypto",
            base_asset=base,
            quote_currency=quote_curr,
            currency=quote_curr,
            price=price,
            bid=_opt_dec((t.get("b") or [None])[0]),
            ask=_opt_dec((t.get("a") or [None])[0]),
            open=open_p,
            high=_opt_dec((t.get("h") or [None, None])[1]),
            low=_opt_dec((t.get("l") or [None, None])[1]),
            volume=_opt_dec((t.get("v") or [None, None])[1]),
            change=change,
            change_percent=change_pct,
            source=self.name,
            data_status="delayed",
            observed_at=received_at,
            received_at=received_at,
        )
        await self.cache.set(cache_key, quote, ttl_seconds=self.config.quote_cache_ttl_seconds)
        return quote

    async def get_bars(
        self,
        symbol: str,
        exchange: str = "kraken",
        interval: Interval = "1m",
        range_: str = "1d",
    ) -> list[Bar]:
        if interval not in CRYPTO_INTERVALS and interval != "60m":
            raise InvalidRequestError(f"Unsupported crypto interval '{interval}'.")
        if interval not in KRAKEN_INTERVAL_MINUTES:
            raise ProviderError(f"KrakenProvider does not support interval '{interval}'.")

        interval_mins = KRAKEN_INTERVAL_MINUTES[interval]
        kraken_pair, _, _, _ = to_kraken_pair(symbol)

        cache_key = f"kraken:bars:{kraken_pair}:{interval_mins}:{range_.lower()}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        result, received_at = await self._request_json(
            "/0/public/OHLC",
            params={"pair": kraken_pair, "interval": interval_mins},
        )
        pair_key = self._first_non_last_key(result)
        rows = result.get(pair_key) or []

        # Kraken OHLC row: [time(s), open, high, low, close, vwap, volume, count]
        bars: list[Bar] = []
        for row in rows:
            if not isinstance(row, list) or len(row) < 7:
                continue
            bar_time = epoch_to_utc(int(row[0]))
            close_time = bar_time + timedelta(minutes=interval_mins)
            is_closed = close_time <= received_at

            bars.append(
                Bar(
                    time=bar_time,
                    open=_dec(row[1]),
                    high=_dec(row[2]),
                    low=_dec(row[3]),
                    close=_dec(row[4]),
                    volume=_dec(row[6]),
                    exchange=self.exchange,
                    is_closed=is_closed,
                    source=self.name,
                    data_status="historical" if is_closed else "delayed",
                    observed_at=close_time if is_closed else received_at,
                    received_at=received_at,
                )
            )

        bars.sort(key=lambda b: b.time)
        ttl = (
            self.config.daily_bars_cache_ttl_seconds
            if interval == "1d"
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
