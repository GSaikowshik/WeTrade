"""Binance public spot market data provider and optional WebSocket stream."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
import logging
import re
import time
from typing import Any, AsyncIterator, Callable, Optional, Sequence

import httpx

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
from market_data.market_hours import ensure_utc

logger = logging.getLogger(__name__)

BINANCE_HOSTS = (
    "https://data-api.binance.vision",
    "https://api.binance.com",
)
BINANCE_WS_BASE = "wss://stream.binance.com:9443/ws"

BINANCE_INTERVAL_MAP: dict[str, str] = {
    "1m": "1m",
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1h",
    "60m": "1h",
    "4h": "4h",
    "1d": "1d",
}

_INTERVAL_MS: dict[str, int] = {
    "1m": 60_000,
    "5m": 300_000,
    "15m": 900_000,
    "30m": 1_800_000,
    "1h": 3_600_000,
    "4h": 14_400_000,
    "1d": 86_400_000,
}

_RANGE_RE = re.compile(r"^(\d+)(m|h|d|wk|mo|y)$", re.IGNORECASE)


def _range_to_timedelta(range_: str) -> timedelta:
    norm = range_.strip().lower()
    m = _RANGE_RE.match(norm)
    if not m:
        raise InvalidRequestError(f"Unsupported crypto range '{range_}'. Examples: 1h, 4h, 1d, 7d, 30d.")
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


def _ms_to_utc(ms: int | float) -> datetime:
    return datetime.fromtimestamp(float(ms) / 1000.0, tz=timezone.utc)


def _dec(val: Any) -> Decimal:
    return val if isinstance(val, Decimal) else Decimal(str(val))


def _opt_dec(val: Any) -> Optional[Decimal]:
    if val is None or val == "":
        return None
    return _dec(val)


class BinanceProvider(MarketDataProvider):
    """Primary crypto provider backed by Binance public Spot REST API."""

    name = "binance"
    exchange = "binance"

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

    def _to_native_symbol(self, symbol: str) -> tuple[str, str, str]:
        base, quote = parse_crypto_pair(symbol)
        return f"{base}{quote}", base, quote

    async def _request_json(
        self,
        path: str,
        params: Optional[dict[str, Any]] = None,
    ) -> tuple[Any, datetime]:
        self.health.ensure_healthy()

        last_exc: Optional[Exception] = None
        for host in BINANCE_HOSTS:
            url = f"{host}{path}"
            try:
                resp = await self.http.get(url, params=params)
                received_at = ensure_utc(self._now_fn())
                payload = json.loads(resp.text, parse_float=Decimal)
                return payload, received_at
            except ProviderRateLimitError as exc:
                self.health.mark_unhealthy(exc.retry_after, str(exc))
                raise
            except ProviderBlockedError as exc:
                self.health.mark_unhealthy(self.config.geo_block_cooldown_seconds, str(exc))
                raise
            except (ProviderError, json.JSONDecodeError) as exc:
                last_exc = exc

        raise ProviderError(f"Binance request failed for {path}: {last_exc}")

    async def _get_exchange_info(self) -> tuple[list[AssetInfo], datetime]:
        cache_key = "binance:exchangeInfo"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached, ensure_utc(self._now_fn())

        payload, received_at = await self._request_json("/api/v3/exchangeInfo")
        symbols_data = payload.get("symbols") or []
        server_time_ms = payload.get("serverTime")
        observed_at = _ms_to_utc(server_time_ms) if server_time_ms is not None else received_at

        assets: list[AssetInfo] = []
        for s in symbols_data:
            if str(s.get("status") or "").upper() != "TRADING":
                continue
            base = str(s.get("baseAsset") or "").upper()
            quote = str(s.get("quoteAsset") or "").upper()
            if not base or not quote:
                continue

            tick_size: Optional[Decimal] = None
            step_size: Optional[Decimal] = None
            for flt in s.get("filters") or []:
                ftype = flt.get("filterType")
                if ftype == "PRICE_FILTER" and flt.get("tickSize") is not None:
                    tick_size = _dec(flt["tickSize"])
                elif ftype == "LOT_SIZE" and flt.get("stepSize") is not None:
                    step_size = _dec(flt["stepSize"])

            canonical = f"{base}-{quote}"
            assets.append(
                AssetInfo(
                    symbol=canonical,
                    name=f"{base}/{quote}",
                    exchange=self.exchange,
                    market="crypto",
                    base_asset=base,
                    quote_currency=quote,
                    currency=quote,
                    instrument_type="CRYPTO",
                    price_tick_size=tick_size,
                    qty_step_size=step_size,
                    source=self.name,
                    data_status="delayed",
                    observed_at=observed_at,
                    received_at=received_at,
                )
            )

        await self.cache.set(cache_key, assets, ttl_seconds=3600.0)
        return assets, received_at

    async def search(self, query: str) -> list[AssetInfo]:
        clean = query.strip().upper()
        if not clean:
            raise InvalidRequestError("Search query cannot be empty.")

        assets, _ = await self._get_exchange_info()
        clean_compact = clean.replace("-", "").replace("/", "")
        return [
            a
            for a in assets
            if clean in a.symbol
            or clean_compact in a.symbol.replace("-", "")
            or (a.base_asset and clean in a.base_asset)
        ]

    def _parse_24hr_ticker(
        self,
        payload: dict[str, Any],
        canonical: str,
        base: str,
        quote_curr: str,
        received_at: datetime,
    ) -> Quote:
        if not isinstance(payload, dict) or "lastPrice" not in payload:
            raise ProviderError(f"Malformed Binance 24hr ticker payload for {canonical}")

        price = _dec(payload["lastPrice"])
        if price <= 0:
            raise ProviderError(f"Binance returned non-positive price for {canonical}")

        close_ms = payload.get("closeTime")
        observed_at = _ms_to_utc(close_ms) if close_ms is not None else received_at

        return Quote(
            symbol=canonical,
            exchange=self.exchange,
            market="crypto",
            base_asset=base,
            quote_currency=quote_curr,
            currency=quote_curr,
            price=price,
            bid=_opt_dec(payload.get("bidPrice")),
            ask=_opt_dec(payload.get("askPrice")),
            previous_close=_opt_dec(payload.get("prevClosePrice")),
            change=_opt_dec(payload.get("priceChange")),
            change_percent=_opt_dec(payload.get("priceChangePercent")),
            open=_opt_dec(payload.get("openPrice")),
            high=_opt_dec(payload.get("highPrice")),
            low=_opt_dec(payload.get("lowPrice")),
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

    async def get_quote(self, symbol: str, exchange: str = "binance") -> Quote:
        native_sym, base, quote_curr = self._to_native_symbol(symbol)
        canonical = f"{base}-{quote_curr}"
        cache_key = f"binance:quote:{native_sym}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        payload, received_at = await self._request_json(
            "/api/v3/ticker/24hr",
            params={"symbol": native_sym},
        )
        quote = self._parse_24hr_ticker(payload, canonical, base, quote_curr, received_at)
        await self.cache.set(cache_key, quote, ttl_seconds=self.config.quote_cache_ttl_seconds)
        return quote

    async def get_quotes(
        self,
        symbols: Sequence[str],
        exchange: str = "binance",
    ) -> dict[str, Quote]:
        """Batch-fetches 24h tickers in one HTTP call using Binance `symbols=[...]`."""
        if not symbols:
            return {}

        out: dict[str, Quote] = {}
        missing: list[tuple[str, str, str, str, str]] = []  # (raw, native, canonical, base, quote)
        for raw in symbols:
            native_sym, base, quote_curr = self._to_native_symbol(raw)
            canonical = f"{base}-{quote_curr}"
            cached = await self.cache.get(f"binance:quote:{native_sym}")
            if cached is not None:
                out[raw] = cached
            else:
                missing.append((raw, native_sym, canonical, base, quote_curr))

        if not missing:
            return out

        symbols_json = json.dumps([m[1] for m in missing], separators=(",", ":"))
        payload, received_at = await self._request_json(
            "/api/v3/ticker/24hr",
            params={"symbols": symbols_json},
        )
        if not isinstance(payload, list):
            raise ProviderError("Malformed Binance batch 24hr ticker response")

        by_native = {str(item.get("symbol") or "").upper(): item for item in payload if isinstance(item, dict)}
        for raw, native_sym, canonical, base, quote_curr in missing:
            item = by_native.get(native_sym)
            if item is None:
                continue
            quote = self._parse_24hr_ticker(item, canonical, base, quote_curr, received_at)
            await self.cache.set(
                f"binance:quote:{native_sym}",
                quote,
                ttl_seconds=self.config.quote_cache_ttl_seconds,
            )
            out[raw] = quote
        return out

    async def get_bars(
        self,
        symbol: str,
        exchange: str = "binance",
        interval: Interval = "1m",
        range_: str = "1d",
    ) -> list[Bar]:
        if interval not in BINANCE_INTERVAL_MAP:
            raise InvalidRequestError(
                f"Unsupported crypto interval '{interval}'. Supported: {', '.join(CRYPTO_INTERVALS)}."
            )
        binance_interval = BINANCE_INTERVAL_MAP[interval]
        native_sym, _, _ = self._to_native_symbol(symbol)

        cache_key = f"binance:bars:{native_sym}:{binance_interval}:{range_.lower()}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        delta = _range_to_timedelta(range_)
        now_utc = ensure_utc(self._now_fn())
        target_start_ms = int((now_utc - delta).timestamp() * 1000)
        interval_ms = _INTERVAL_MS[binance_interval]
        estimated_candles = max(1, int(delta.total_seconds() * 1000 // interval_ms) + 2)

        all_rows: list[list[Any]] = []
        end_time_ms: Optional[int] = None
        received_at = now_utc

        # Page backwards with endTime up to 5 pages (max 1000 candles per call)
        pages = 0
        max_pages = 5
        while pages < max_pages:
            pages += 1
            batch_limit = min(1000, max(estimated_candles - len(all_rows), 100))
            params: dict[str, Any] = {
                "symbol": native_sym,
                "interval": binance_interval,
                "limit": batch_limit,
            }
            if end_time_ms is not None:
                params["endTime"] = end_time_ms

            rows, received_at = await self._request_json("/api/v3/klines", params=params)
            if not isinstance(rows, list) or not rows:
                break

            all_rows = rows + all_rows
            earliest_open_ms = int(rows[0][0])
            if earliest_open_ms <= target_start_ms or len(rows) < batch_limit:
                break
            end_time_ms = earliest_open_ms - 1

        bars: list[Bar] = []
        seen_times: set[int] = set()
        for row in all_rows:
            if not isinstance(row, list) or len(row) < 7:
                continue
            open_ms = int(row[0])
            if open_ms in seen_times:
                continue
            seen_times.add(open_ms)

            open_time = _ms_to_utc(open_ms)
            close_time = _ms_to_utc(int(row[6]))
            is_closed = close_time <= received_at

            if is_closed:
                status = "historical"
                observed_at = close_time
            else:
                status = classify_crypto_ticker_status(received_at, received_at, is_exchange_direct=True)
                observed_at = received_at

            bars.append(
                Bar(
                    time=open_time,
                    open=_dec(row[1]),
                    high=_dec(row[2]),
                    low=_dec(row[3]),
                    close=_dec(row[4]),
                    volume=_dec(row[5]),
                    exchange=self.exchange,
                    is_closed=is_closed,
                    source=self.name,
                    data_status=status,
                    observed_at=observed_at,
                    received_at=received_at,
                )
            )

        bars.sort(key=lambda b: b.time)
        ttl = (
            self.config.daily_bars_cache_ttl_seconds
            if binance_interval == "1d"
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


class BinanceStream:
    """
    Optional WebSocket streaming helper for Binance Spot (`kline` & `bookTicker`).
    Includes exponential backoff reconnection (Binance disconnects every 24h)
    and standard ping/pong keepalive handling.
    """

    def __init__(
        self,
        ws_base_url: str = BINANCE_WS_BASE,
        max_reconnect_backoff_seconds: float = 30.0,
    ):
        self.ws_base_url = ws_base_url.rstrip("/")
        self.max_reconnect_backoff_seconds = max_reconnect_backoff_seconds

    async def stream_klines(
        self,
        symbol: str,
        interval: str = "1m",
    ) -> AsyncIterator[Bar]:
        import websockets

        if interval not in BINANCE_INTERVAL_MAP:
            raise InvalidRequestError(f"Unsupported interval '{interval}' for BinanceStream.")
        base, quote = parse_crypto_pair(symbol)
        stream_sym = f"{base}{quote}".lower()
        ws_url = f"{self.ws_base_url}/{stream_sym}@kline_{BINANCE_INTERVAL_MAP[interval]}"

        backoff = 1.0
        while True:
            try:
                async with websockets.connect(
                    ws_url,
                    ping_interval=20,
                    ping_timeout=20,
                ) as ws:
                    backoff = 1.0
                    async for raw_msg in ws:
                        received_at = datetime.now(timezone.utc)
                        data = json.loads(raw_msg, parse_float=Decimal)
                        k = data.get("k")
                        if not isinstance(k, dict):
                            continue
                        event_ms = data.get("E")
                        observed_at = (
                            _ms_to_utc(event_ms) if event_ms is not None else received_at
                        )
                        is_closed = bool(k.get("x", False))
                        yield Bar(
                            time=_ms_to_utc(int(k["t"])),
                            open=_dec(k["o"]),
                            high=_dec(k["h"]),
                            low=_dec(k["l"]),
                            close=_dec(k["c"]),
                            volume=_dec(k["v"]),
                            exchange="binance",
                            is_closed=is_closed,
                            source="binance_ws",
                            data_status=classify_crypto_ticker_status(
                                observed_at, received_at, is_exchange_direct=True
                            ),
                            observed_at=observed_at,
                            received_at=received_at,
                        )
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("BinanceStream kline disconnected (%s); reconnecting in %.1fs", exc, backoff)
                await asyncio.sleep(backoff)
                backoff = min(self.max_reconnect_backoff_seconds, backoff * 2.0)

    async def stream_book_ticker(self, symbol: str) -> AsyncIterator[Quote]:
        import websockets

        base, quote = parse_crypto_pair(symbol)
        canonical = f"{base}-{quote}"
        stream_sym = f"{base}{quote}".lower()
        ws_url = f"{self.ws_base_url}/{stream_sym}@bookTicker"

        backoff = 1.0
        while True:
            try:
                async with websockets.connect(
                    ws_url,
                    ping_interval=20,
                    ping_timeout=20,
                ) as ws:
                    backoff = 1.0
                    async for raw_msg in ws:
                        received_at = datetime.now(timezone.utc)
                        data = json.loads(raw_msg, parse_float=Decimal)
                        if "b" not in data or "a" not in data:
                            continue
                        bid = _dec(data["b"])
                        ask = _dec(data["a"])
                        mid = ((bid + ask) / Decimal("2")).quantize(Decimal("0.00000001"))
                        yield Quote(
                            symbol=canonical,
                            exchange="binance",
                            market="crypto",
                            base_asset=base,
                            quote_currency=quote,
                            currency=quote,
                            price=mid,
                            bid=bid,
                            ask=ask,
                            source="binance_ws",
                            data_status="live",
                            observed_at=received_at,
                            received_at=received_at,
                        )
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("BinanceStream bookTicker disconnected (%s); reconnecting in %.1fs", exc, backoff)
                await asyncio.sleep(backoff)
                backoff = min(self.max_reconnect_backoff_seconds, backoff * 2.0)
