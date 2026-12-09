"""Yahoo Finance unofficial market data provider adapter."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from decimal import Decimal
import json
import re
from typing import Any, Awaitable, Callable, Optional, Sequence
import time

import httpx

from market_data.base import (
    AssetInfo,
    Bar,
    Interval,
    MarketDataProvider,
    MarketStatus,
    Quote,
    SUPPORTED_INTERVALS,
)
from market_data.cache import TTLCache
from market_data.config import MarketDataConfig, load_config
from market_data.exceptions import InvalidRequestError, ProviderError
from market_data.http_client import ResilientHttpClient
from market_data.market_hours import (
    classify_exchange_quote_status,
    classify_quote_status,
    ensure_utc,
    epoch_to_utc,
    is_nse_market_open,
    next_nse_open_utc,
)

YAHOO_CHART_HOSTS = (
    "https://query1.finance.yahoo.com",
    "https://query2.finance.yahoo.com",
)
YAHOO_SEARCH_HOSTS = (
    "https://query2.finance.yahoo.com",
    "https://query1.finance.yahoo.com",
)

# Approximate Yahoo Finance historical lookback limits by interval
INTERVAL_MAX_DAYS: dict[str, Optional[int]] = {
    "1m": 7,
    "5m": 60,
    "15m": 60,
    "30m": 60,
    "60m": 730,
    "1d": None,
}

_RANGE_PATTERN = re.compile(r"^(\d+)(d|wk|mo|y)$", re.IGNORECASE)


def _range_to_days(range_: str, now_utc: Optional[datetime] = None) -> Optional[float]:
    norm = range_.strip().lower()
    if norm == "max":
        return None
    if norm == "ytd":
        ref = ensure_utc(now_utc or datetime.now(timezone.utc))
        return float(ref.timetuple().tm_yday)

    match = _RANGE_PATTERN.match(norm)
    if not match:
        raise InvalidRequestError(
            f"Unsupported range '{range_}'. Use values like 1d, 5d, 7d, 1mo, 3mo, 6mo, 1y, 2y, 5y, ytd, max."
        )
    qty = int(match.group(1))
    unit = match.group(2).lower()
    if qty <= 0:
        raise InvalidRequestError(f"Range '{range_}' must be positive.")
    multiplier = {"d": 1, "wk": 7, "mo": 30, "y": 365}[unit]
    return float(qty * multiplier)


def validate_yahoo_interval_and_range(
    interval: str,
    range_: str,
    now_utc: Optional[datetime] = None,
) -> None:
    if interval not in SUPPORTED_INTERVALS:
        raise InvalidRequestError(
            f"Unsupported interval '{interval}'. Supported intervals: {', '.join(SUPPORTED_INTERVALS)}."
        )

    max_days = INTERVAL_MAX_DAYS[interval]
    if max_days is None:
        _range_to_days(range_, now_utc=now_utc)
        return

    requested_days = _range_to_days(range_, now_utc=now_utc)
    if requested_days is None or requested_days > max_days:
        raise InvalidRequestError(
            f"Range '{range_}' exceeds Yahoo Finance limit of {max_days} days for interval '{interval}'."
        )


_PASSTHROUGH_EXCHANGES = {
    "NASDAQ",
    "NYSE",
    "US",
    "AMEX",
    "INDEX",
    "GLOBAL",
    "CBOE",
    "RUSSELL",
    "PHLX",
    "LSE",
    "XETRA",
    "EURONEXT",
    "TSE",
    "HKEX",
    "SSE",
    "SZSE",
    "KRX",
    "ASX",
}


def to_yahoo_symbol(symbol: str, exchange: str = "NSE") -> str:
    clean = symbol.strip().upper()
    if not clean:
        raise InvalidRequestError("Symbol cannot be empty.")
    if clean.startswith("^") or "." in clean:
        return clean

    norm_ex = exchange.strip().upper()
    if norm_ex in {"NSE", "NSI"}:
        return f"{clean}.NS"
    if norm_ex == "BSE":
        return f"{clean}.BO"
    if norm_ex in _PASSTHROUGH_EXCHANGES:
        return clean
    raise InvalidRequestError(
        f"Unsupported exchange '{exchange}' for YahooProvider."
    )


def _to_decimal(val: Any) -> Optional[Decimal]:
    if val is None:
        return None
    dec = val if isinstance(val, Decimal) else Decimal(str(val))
    return dec.quantize(Decimal("0.0001"))


def _to_int(val: Any) -> Optional[int]:
    if val is None:
        return None
    return int(val)


def _infer_exchange_from_yahoo(meta: dict[str, Any], requested_exchange: str) -> str:
    ex_name = str(meta.get("exchangeName") or "").upper()
    if ex_name in {"NSI", "NSE"}:
        return "NSE"
    if ex_name == "BSE":
        return "BSE"
    if ex_name in {"NMS", "NGM", "NCM", "NAS"}:
        return "NASDAQ"
    if ex_name == "NYQ":
        return "NYSE"
    if ex_name == "LSE":
        return "LSE"
    if ex_name in {"GER", "FRA"}:
        return "XETRA"
    if ex_name == "PAR":
        return "EURONEXT"
    if ex_name in {"JPX", "TYO"}:
        return "TSE"
    if ex_name == "HKG":
        return "HKEX"
    if ex_name == "SHH":
        return "SSE"
    if ex_name == "SHZ":
        return "SZSE"
    if ex_name == "KSC":
        return "KRX"
    if ex_name == "ASX":
        return "ASX"
    sym = str(meta.get("symbol") or "").upper()
    if sym.endswith(".NS") or sym in {"^NSEI", "^NSEBANK"}:
        return "NSE"
    if sym.endswith(".BO") or sym == "^BSESN":
        return "BSE"
    return requested_exchange.upper()


class YahooProvider(MarketDataProvider):
    """Market data adapter backed by Yahoo Finance's unofficial chart & search APIs."""

    name = "yahoo_finance"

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
        self._now_fn = now_fn
        self._inflight: dict[str, asyncio.Task[Any]] = {}

    async def _run_coalesced(
        self,
        key: str,
        factory: Callable[[], Awaitable[Any]],
    ) -> Any:
        task = self._inflight.get(key)
        if task is None:
            async def _coro() -> Any:
                return await factory()

            task = asyncio.create_task(_coro())
            self._inflight[key] = task
        try:
            return await asyncio.shield(task)
        finally:
            if self._inflight.get(key) is task and task.done():
                self._inflight.pop(key, None)

    async def _fetch_chart_payload(
        self,
        yahoo_symbol: str,
        interval: str,
        range_: str,
    ) -> tuple[dict[str, Any], datetime]:
        last_exc: Optional[Exception] = None
        for host in YAHOO_CHART_HOSTS:
            url = f"{host}/v8/finance/chart/{yahoo_symbol}"
            try:
                resp = await self.http.get(
                    url,
                    params={"interval": interval, "range": range_},
                )
                received_at = ensure_utc(self._now_fn())
                payload = json.loads(resp.text, parse_float=Decimal)
                chart = payload.get("chart") or {}
                if chart.get("error"):
                    err_desc = chart["error"].get("description") or str(chart["error"])
                    raise ProviderError(f"Yahoo Finance error for {yahoo_symbol}: {err_desc}")
                results = chart.get("result") or []
                if not results:
                    raise ProviderError(f"Yahoo Finance returned empty result for {yahoo_symbol}")
                return results[0], received_at
            except InvalidRequestError:
                raise
            except (ProviderError, json.JSONDecodeError, KeyError, TypeError) as exc:
                last_exc = exc

        raise ProviderError(
            f"Yahoo Finance chart lookup failed for {yahoo_symbol}: {last_exc}"
        )

    async def search(self, query: str) -> list[AssetInfo]:
        clean_query = query.strip()
        if not clean_query:
            raise InvalidRequestError("Search query cannot be empty.")

        cache_key = f"yahoo:search:{clean_query.lower()}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        last_exc: Optional[Exception] = None
        payload: Optional[dict[str, Any]] = None
        received_at = ensure_utc(self._now_fn())

        for host in YAHOO_SEARCH_HOSTS:
            url = f"{host}/v1/finance/search"
            try:
                resp = await self.http.get(
                    url,
                    params={"q": clean_query, "quotesCount": 15, "newsCount": 0},
                )
                received_at = ensure_utc(self._now_fn())
                payload = json.loads(resp.text, parse_float=Decimal)
                break
            except (ProviderError, json.JSONDecodeError) as exc:
                last_exc = exc

        if payload is None:
            raise ProviderError(f"Yahoo search failed for '{clean_query}': {last_exc}")

        results: list[AssetInfo] = []
        for item in payload.get("quotes") or []:
            raw_sym = str(item.get("symbol") or "").strip().upper()
            if not raw_sym:
                continue
            exch_raw = str(item.get("exchange") or "").upper()
            if raw_sym.endswith(".NS") or exch_raw in {"NSI", "NSE"}:
                exchange = "NSE"
                symbol = raw_sym[:-3] if raw_sym.endswith(".NS") else raw_sym
                currency = "INR"
            elif raw_sym.endswith(".BO") or exch_raw == "BSE":
                exchange = "BSE"
                symbol = raw_sym[:-3] if raw_sym.endswith(".BO") else raw_sym
                currency = "INR"
            else:
                exchange = str(item.get("exchDisp") or exch_raw or "UNKNOWN").upper()
                symbol = raw_sym
                currency = "INR" if exchange in {"NSE", "BSE"} else "USD"

            name = str(item.get("longname") or item.get("shortname") or symbol)
            inst_type = str(item.get("quoteType") or "EQUITY").upper()
            results.append(
                AssetInfo(
                    symbol=symbol,
                    name=name,
                    exchange=exchange,
                    currency=currency,
                    instrument_type=inst_type,
                    source=self.name,
                    data_status="delayed",
                    observed_at=received_at,
                    received_at=received_at,
                )
            )

        await self.cache.set(cache_key, results, ttl_seconds=300.0)
        return results

    async def get_quote(self, symbol: str, exchange: str = "NSE") -> Quote:
        yahoo_symbol = to_yahoo_symbol(symbol, exchange)
        cache_key = f"yahoo:quote:{yahoo_symbol}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        async def _load() -> Quote:
            cached_inner = await self.cache.get(cache_key)
            if cached_inner is not None:
                return cached_inner

            result, received_at = await self._fetch_chart_payload(
                yahoo_symbol=yahoo_symbol,
                interval="1d",
                range_="1d",
            )
            meta = result.get("meta") or {}
            price = _to_decimal(meta.get("regularMarketPrice"))
            if price is None or price <= 0:
                raise ProviderError(
                    f"Yahoo Finance returned invalid regularMarketPrice for {yahoo_symbol}"
                )

            prev_close = _to_decimal(meta.get("chartPreviousClose") or meta.get("previousClose"))
            change = _to_decimal(meta.get("fulldayChange"))
            if change is None and prev_close is not None:
                change = price - prev_close
            change_pct = _to_decimal(meta.get("regularMarketChangePercent"))
            if change_pct is None and prev_close and prev_close > 0 and change is not None:
                change_pct = ((change / prev_close) * Decimal("100")).quantize(Decimal("0.001"))

            market_time = meta.get("regularMarketTime")
            observed_at = epoch_to_utc(market_time) if market_time is not None else received_at

            quote_series = ((result.get("indicators") or {}).get("quote") or [{}])[0]
            first_open = next(
                (_to_decimal(v) for v in (quote_series.get("open") or []) if v is not None),
                None,
            )

            clean_symbol = symbol.strip().upper()
            if clean_symbol.endswith(".NS") or clean_symbol.endswith(".BO"):
                clean_symbol = clean_symbol[:-3]

            resolved_ex = _infer_exchange_from_yahoo(meta, exchange)
            if resolved_ex in {"NSE", "BSE"}:
                data_status = classify_quote_status(
                    observed_at_utc=observed_at,
                    now_utc=received_at,
                    proves_live_freshness=False,
                )
            else:
                data_status = classify_exchange_quote_status(
                    exchange=resolved_ex,
                    observed_at_utc=observed_at,
                    now_utc=received_at,
                    proves_live_freshness=False,
                )

            default_currency = "INR" if resolved_ex in {"NSE", "BSE"} else "USD"
            quote = Quote(
                symbol=clean_symbol,
                exchange=resolved_ex,
                currency=str(meta.get("currency") or default_currency).upper(),
                price=price,
                previous_close=prev_close,
                change=change,
                change_percent=change_pct,
                open=first_open,
                high=_to_decimal(meta.get("regularMarketDayHigh")),
                low=_to_decimal(meta.get("regularMarketDayLow")),
                volume=_to_int(meta.get("regularMarketVolume")),
                week_52_high=_to_decimal(meta.get("fiftyTwoWeekHigh")),
                week_52_low=_to_decimal(meta.get("fiftyTwoWeekLow")),
                source=self.name,
                data_status=data_status,
                observed_at=observed_at,
                received_at=received_at,
            )
            await self.cache.set(cache_key, quote, ttl_seconds=self.config.quote_cache_ttl_seconds)
            return quote

        return await self._run_coalesced(cache_key, _load)

    async def get_quotes(
        self,
        symbols: Sequence[str],
        exchange: str = "NSE",
    ) -> dict[str, Quote]:
        """
        Batch-fetches quotes for multiple symbols in a single Yahoo `/v8/finance/spark`
        request, avoiding per-symbol rate-limit serialization delays.
        """
        if not symbols:
            return {}

        sym_map: dict[str, str] = {}
        out: dict[str, Quote] = {}
        missing_yahoo: list[str] = []

        for raw_sym in symbols:
            ysym = to_yahoo_symbol(raw_sym, exchange)
            clean = raw_sym.strip().upper()
            if clean.endswith(".NS") or clean.endswith(".BO"):
                clean = clean[:-3]
            sym_map[ysym] = clean

            cached = await self.cache.get(f"yahoo:quote:{ysym}")
            if cached is not None:
                out[clean] = cached
            else:
                missing_yahoo.append(ysym)

        if not missing_yahoo:
            return out

        joined = ",".join(missing_yahoo)
        batch_key = f"yahoo:spark:{joined}"

        async def _fetch_batch() -> dict[str, Quote]:
            last_exc: Optional[Exception] = None
            payload: Optional[dict[str, Any]] = None
            received_at = ensure_utc(self._now_fn())

            for host in YAHOO_CHART_HOSTS:
                url = f"{host}/v8/finance/spark"
                try:
                    resp = await self.http.get(
                        url,
                        params={"symbols": joined, "range": "1d", "interval": "1d"},
                    )
                    received_at = ensure_utc(self._now_fn())
                    payload = json.loads(resp.text, parse_float=Decimal)
                    break
                except (ProviderError, json.JSONDecodeError) as exc:
                    last_exc = exc

            if payload is None or not isinstance(payload, dict):
                raise ProviderError(f"Yahoo Finance spark batch lookup failed: {last_exc}")

            batch_out: dict[str, Quote] = {}
            for ysym, clean in sym_map.items():
                if clean in out:
                    continue
                item = payload.get(ysym)
                if not isinstance(item, dict):
                    continue
                price = _to_decimal(item.get("fulldayPrice"))
                if price is None:
                    closes = [c for c in (item.get("close") or []) if c is not None]
                    price = _to_decimal(closes[-1]) if closes else None
                if price is None or price <= 0:
                    continue

                prev_close = _to_decimal(item.get("chartPreviousClose") or item.get("previousClose"))
                change = _to_decimal(item.get("fulldayChange"))
                if change is None and prev_close is not None:
                    change = price - prev_close
                change_pct = _to_decimal(item.get("fulldayChangePercent"))
                if change_pct is None and prev_close and prev_close > 0 and change is not None:
                    change_pct = ((change / prev_close) * Decimal("100")).quantize(Decimal("0.001"))

                timestamps = [t for t in (item.get("timestamp") or []) if t is not None]
                observed_at = epoch_to_utc(timestamps[-1]) if timestamps else received_at

                if ysym.endswith(".BO") or ysym == "^BSESN":
                    ex = "BSE"
                elif ysym.endswith(".NS") or ysym in {"^NSEI", "^NSEBANK"}:
                    ex = "NSE"
                else:
                    ex = exchange.strip().upper() or "NSE"

                default_curr = "INR" if ex in {"NSE", "BSE"} else "USD"
                curr = str(item.get("currency") or default_curr).upper()
                data_status = (
                    classify_quote_status(
                        observed_at_utc=observed_at,
                        now_utc=received_at,
                        proves_live_freshness=False,
                    )
                    if ex in {"NSE", "BSE"}
                    else classify_exchange_quote_status(
                        exchange=ex,
                        observed_at_utc=observed_at,
                        now_utc=received_at,
                        proves_live_freshness=False,
                    )
                )
                quote = Quote(
                    symbol=clean,
                    exchange=ex,
                    currency=curr,
                    price=price,
                    previous_close=prev_close,
                    change=change,
                    change_percent=change_pct,
                    open=None,
                    high=None,
                    low=None,
                    volume=None,
                    source=self.name,
                    data_status=data_status,
                    observed_at=observed_at,
                    received_at=received_at,
                )
                await self.cache.set(
                    f"yahoo:quote:{ysym}",
                    quote,
                    ttl_seconds=self.config.quote_cache_ttl_seconds,
                )
                batch_out[clean] = quote
            return batch_out

        fetched = await self._run_coalesced(batch_key, _fetch_batch)
        out.update(fetched)
        return out

    async def get_bars(
        self,
        symbol: str,
        exchange: str = "NSE",
        interval: Interval = "1m",
        range_: str = "1d",
    ) -> list[Bar]:
        now_utc = ensure_utc(self._now_fn())
        validate_yahoo_interval_and_range(interval=interval, range_=range_, now_utc=now_utc)
        yahoo_symbol = to_yahoo_symbol(symbol, exchange)

        cache_key = f"yahoo:bars:{yahoo_symbol}:{interval}:{range_.lower()}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        async def _load_bars() -> list[Bar]:
            cached_inner = await self.cache.get(cache_key)
            if cached_inner is not None:
                return cached_inner

            result, received_at = await self._fetch_chart_payload(
                yahoo_symbol=yahoo_symbol,
                interval=interval,
                range_=range_,
            )

            timestamps = result.get("timestamp") or []
            quote_list = (result.get("indicators") or {}).get("quote") or []
            if not quote_list or not timestamps:
                return []

            q = quote_list[0]
            opens = q.get("open") or []
            highs = q.get("high") or []
            lows = q.get("low") or []
            closes = q.get("close") or []
            volumes = q.get("volume") or []

            meta = result.get("meta") or {}
            meta_time = meta.get("regularMarketTime")
            meta_observed = epoch_to_utc(meta_time) if meta_time is not None else received_at
            inferred_ex = _infer_exchange_from_yahoo(meta, exchange)

            bars: list[Bar] = []
            for idx, ts in enumerate(timestamps):
                if ts is None:
                    continue
                o = _to_decimal(opens[idx]) if idx < len(opens) else None
                h = _to_decimal(highs[idx]) if idx < len(highs) else None
                l = _to_decimal(lows[idx]) if idx < len(lows) else None
                c = _to_decimal(closes[idx]) if idx < len(closes) else None
                if o is None or h is None or l is None or c is None:
                    continue
                vol_raw = volumes[idx] if idx < len(volumes) else None
                vol = int(vol_raw) if vol_raw is not None else 0
                bar_time = epoch_to_utc(ts)

                bars.append(
                    Bar(
                        time=bar_time,
                        open=o,
                        high=h,
                        low=l,
                        close=c,
                        volume=vol,
                        exchange=inferred_ex,
                        source=self.name,
                        data_status="historical",
                        observed_at=max(bar_time, meta_observed) if idx == len(timestamps) - 1 else bar_time,
                        received_at=received_at,
                    )
                )

            ttl = (
                self.config.daily_bars_cache_ttl_seconds
                if interval == "1d"
                else self.config.intraday_bars_cache_ttl_seconds
            )
            await self.cache.set(cache_key, bars, ttl_seconds=ttl)
            return bars

        return await self._run_coalesced(cache_key, _load_bars)

    async def get_market_status(self) -> MarketStatus:
        cache_key = "yahoo:market_status:NSE"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        async def _load_status() -> MarketStatus:
            cached_inner = await self.cache.get(cache_key)
            if cached_inner is not None:
                return cached_inner

            result, received_at = await self._fetch_chart_payload(
                yahoo_symbol="^NSEI",
                interval="1d",
                range_="5d",
            )
            meta = result.get("meta") or {}
            reg_time = meta.get("regularMarketTime")
            observed_at = epoch_to_utc(reg_time) if reg_time is not None else received_at

            is_open = is_nse_market_open(received_at)
            status = MarketStatus(
                exchange="NSE",
                is_open=is_open,
                session="open" if is_open else "closed",
                as_of=observed_at,
                next_open=None if is_open else next_nse_open_utc(received_at),
                message=(
                    "NSE regular cash session open (09:15-15:30 IST)."
                    if is_open
                    else "NSE regular cash session closed (Mon-Fri 09:15-15:30 IST)."
                ),
                source=self.name,
                data_status="delayed" if is_open else "historical",
                observed_at=observed_at,
                received_at=received_at,
            )
            ttl = self.config.quote_cache_ttl_seconds if is_open else 300.0
            await self.cache.set(cache_key, status, ttl_seconds=ttl)
            return status

        return await self._run_coalesced(cache_key, _load_status)
