"""Global Markets service: catalogue seeding, normalized quotes, history, movers, sectors, and search."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from decimal import Decimal
import json
import logging
from pathlib import Path
import sys
import time
from typing import Optional, Sequence

from sqlalchemy import or_
from sqlalchemy.orm import Session

_REPO_ROOT = Path(__file__).resolve().parents[3]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from market_data.market_hours import get_exchange_session_info  # noqa: E402
from market_data.providers.yahoo import YahooProvider  # noqa: E402
from app.models import Asset, MarketInstrument  # noqa: E402
from app.schemas import (  # noqa: E402
    ConstituentsResponseOut,
    MarketBreadthOut,
    MarketInstrumentOut,
    MarketMoversOut,
    SectorPerformanceOut,
)
from app.services.market_data_sync import is_live_sync_enabled  # noqa: E402

logger = logging.getLogger(__name__)

_CATALOGUE_PATH = _REPO_ROOT / "market_data" / "global_catalogue.json"
_yahoo_provider: Optional[YahooProvider] = None
_refresh_lock = asyncio.Lock()
_last_batch_refresh: dict[str, float] = {}

_TIMEFRAME_MAP: dict[str, tuple[str, str]] = {
    "1D": ("5m", "1d"),
    "1W": ("15m", "5d"),
    "1M": ("60m", "1mo"),
    "3M": ("1d", "3mo"),
    "6M": ("1d", "6mo"),
    "1Y": ("1d", "1y"),
    "5Y": ("1d", "5y"),
    "ALL": ("1d", "max"),
}


def get_yahoo_provider() -> YahooProvider:
    global _yahoo_provider
    if _yahoo_provider is None:
        _yahoo_provider = YahooProvider()
    return _yahoo_provider


def set_yahoo_provider(provider: Optional[YahooProvider]) -> None:
    global _yahoo_provider
    _yahoo_provider = provider


def _to_float(val: Optional[Decimal | float | int]) -> Optional[float]:
    return float(val) if val is not None else None


def _compute_market_status(exchange: str, has_provider: bool) -> str:
    if not has_provider:
        return "unknown"
    info = get_exchange_session_info(exchange)
    return str(info["session"])


def to_instrument_out(inst: MarketInstrument) -> MarketInstrumentOut:
    has_provider = bool(inst.provider_symbol)
    status = _compute_market_status(inst.exchange, has_provider)
    data_type = inst.data_type or "unavailable"
    if inst.last_value is not None and data_type == "unavailable":
        data_type = "delayed"
    if data_type == "historical":
        data_type = "delayed" if status == "open" else "historical"

    return MarketInstrumentOut(
        instrument_id=inst.id,
        symbol=inst.symbol,
        provider_symbol=inst.provider_symbol,
        name=inst.name,
        instrument_type=inst.instrument_type,
        exchange=inst.exchange,
        market=inst.market,
        country=inst.country,
        currency=inst.currency,
        category=inst.category,
        region=inst.region,
        sector=inst.sector,
        industry=inst.industry,
        market_cap_tier=inst.market_cap_tier,
        is_ticker_featured=bool(inst.is_ticker_featured),
        is_supported=has_provider,
        is_tradable_virtual=inst.asset_id is not None,
        asset_id=inst.asset_id,
        last_value=_to_float(inst.last_value),
        absolute_change=_to_float(inst.absolute_change),
        percentage_change=_to_float(inst.percentage_change),
        open=_to_float(inst.open_price),
        high=_to_float(inst.high_price),
        low=_to_float(inst.low_price),
        previous_close=_to_float(inst.previous_close),
        volume=_to_float(inst.volume),
        market_cap=_to_float(inst.market_cap),
        week_52_high=_to_float(inst.week_52_high),
        week_52_low=_to_float(inst.week_52_low),
        timestamp=inst.last_updated_at,
        market_status=status,
        data_source=inst.data_source,
        data_type=data_type,
        is_stale=bool(inst.is_stale),
    )


def seed_global_catalogue(db: Session) -> None:
    """Upserts global indices and stocks from `market_data/global_catalogue.json`."""
    if not _CATALOGUE_PATH.exists():
        logger.warning("Global catalogue not found at %s", _CATALOGUE_PATH)
        return

    raw = json.loads(_CATALOGUE_PATH.read_text(encoding="utf-8"))
    existing_assets = {
        (a.symbol.upper(), a.exchange.upper()): a.id
        for a in db.query(Asset).filter(Asset.is_enabled == True).all()  # noqa: E712
    }

    def _upsert(item: dict, instrument_type: str) -> None:
        symbol = str(item["symbol"]).strip().upper()
        exchange = str(item["exchange"]).strip().upper()
        asset_id = existing_assets.get((symbol, exchange))
        row = (
            db.query(MarketInstrument)
            .filter(MarketInstrument.symbol == symbol, MarketInstrument.exchange == exchange)
            .first()
        )
        if row:
            row.provider_symbol = item.get("provider_symbol")
            row.name = item["name"]
            row.instrument_type = instrument_type
            row.market = item["market"]
            row.country = item["country"]
            row.currency = item["currency"]
            row.category = item.get("category")
            row.region = item.get("region")
            row.sector = item.get("sector")
            row.industry = item.get("industry")
            row.market_cap_tier = item.get("market_cap_tier")
            row.is_ticker_featured = bool(item.get("is_ticker_featured", False))
            if asset_id is not None:
                row.asset_id = asset_id
            return

        db.add(
            MarketInstrument(
                symbol=symbol,
                provider_symbol=item.get("provider_symbol"),
                name=item["name"],
                instrument_type=instrument_type,
                exchange=exchange,
                market=item["market"],
                country=item["country"],
                currency=item["currency"],
                category=item.get("category"),
                region=item.get("region"),
                sector=item.get("sector"),
                industry=item.get("industry"),
                market_cap_tier=item.get("market_cap_tier"),
                is_ticker_featured=bool(item.get("is_ticker_featured", False)),
                is_active=True,
                asset_id=asset_id,
                data_type="unavailable",
                market_status=_compute_market_status(exchange, bool(item.get("provider_symbol"))),
                is_stale=False,
            )
        )

    for idx_item in raw.get("indices", []):
        _upsert(idx_item, "INDEX")
    for stk_item in raw.get("stocks", []):
        _upsert(stk_item, "EQUITY")
    db.commit()


def _apply_quote(inst: MarketInstrument, quote) -> None:
    inst.last_value = quote.price
    if quote.change is not None:
        inst.absolute_change = quote.change
    if quote.change_percent is not None:
        inst.percentage_change = quote.change_percent
    if quote.open is not None:
        inst.open_price = quote.open
    if quote.high is not None:
        inst.high_price = quote.high
    if quote.low is not None:
        inst.low_price = quote.low
    if quote.previous_close is not None:
        inst.previous_close = quote.previous_close
    if quote.volume is not None:
        inst.volume = Decimal(str(quote.volume))
    if quote.week_52_high is not None:
        inst.week_52_high = quote.week_52_high
    if quote.week_52_low is not None:
        inst.week_52_low = quote.week_52_low
    if quote.market_cap is not None:
        inst.market_cap = quote.market_cap
    inst.data_source = quote.source
    inst.data_type = "realtime" if quote.data_status == "live" else ("delayed" if quote.data_status in {"delayed", "historical"} else quote.data_status)
    inst.market_status = _compute_market_status(inst.exchange, True)
    inst.is_stale = False
    inst.last_updated_at = quote.observed_at


async def refresh_instruments_quotes(
    db: Session,
    instruments: Sequence[MarketInstrument],
    batch_key: str = "default",
    force: bool = False,
) -> None:
    """Batch-refreshes supported instruments via YahooProvider with TTL cooldown and stale fallback."""
    if not is_live_sync_enabled() or not instruments:
        return

    supported = [i for i in instruments if i.provider_symbol]
    if not supported:
        return

    now_mono = time.monotonic()
    any_open = any(get_exchange_session_info(i.exchange)["is_open"] for i in supported)
    cooldown = 20.0 if any_open else 180.0
    has_unfetched = any(i.last_value is None for i in supported)

    if not force and not has_unfetched:
        last = _last_batch_refresh.get(batch_key, 0.0)
        if last > 0 and (now_mono - last) < cooldown:
            return

    async with _refresh_lock:
        if not force and not has_unfetched:
            last = _last_batch_refresh.get(batch_key, 0.0)
            if last > 0 and (time.monotonic() - last) < cooldown:
                return

        provider = get_yahoo_provider()
        # Group into chunks of 20 provider symbols to stay well within URL/rate limits
        by_psym: dict[str, MarketInstrument] = {
            str(i.provider_symbol).upper(): i for i in supported
        }
        psyms = list(by_psym.keys())
        updated = False

        for start in range(0, len(psyms), 20):
            chunk = psyms[start : start + 20]
            try:
                quotes_map = await provider.get_quotes(chunk, exchange="GLOBAL")
                for psym, inst in by_psym.items():
                    if psym not in chunk:
                        continue
                    q = quotes_map.get(psym)
                    if q is not None:
                        _apply_quote(inst, q)
                        updated = True
                    elif inst.last_value is not None:
                        inst.is_stale = True
            except Exception as exc:
                logger.warning("Batch quote refresh failed for chunk %s: %s", chunk[:3], exc)
                for psym in chunk:
                    inst = by_psym[psym]
                    if inst.last_value is not None:
                        inst.is_stale = True

        if updated:
            db.commit()
            for inst in supported:
                db.refresh(inst)
            _last_batch_refresh[batch_key] = time.monotonic()


async def refresh_single_instrument_quote(
    db: Session,
    inst: MarketInstrument,
) -> MarketInstrument:
    """Refreshes a single instrument's full quote (including OHLC and 52w range)."""
    if not is_live_sync_enabled() or not inst.provider_symbol:
        return inst

    provider = get_yahoo_provider()
    try:
        q = await provider.get_quote(inst.provider_symbol, exchange=inst.exchange)
        _apply_quote(inst, q)
        db.commit()
        db.refresh(inst)
    except Exception as exc:
        logger.warning("Single quote refresh failed for %s (%s): %s", inst.symbol, inst.provider_symbol, exc)
        if inst.last_value is not None:
            inst.is_stale = True
            db.commit()
            db.refresh(inst)
    return inst


async def fetch_instrument_history(
    inst: MarketInstrument,
    timeframe: str = "1M",
) -> list[dict]:
    """Fetches historical OHLCV bars for an index or stock."""
    if not inst.provider_symbol or not is_live_sync_enabled():
        return []

    tf = timeframe.strip().upper()
    if tf not in _TIMEFRAME_MAP:
        tf = "1M"
    interval, range_ = _TIMEFRAME_MAP[tf]

    provider = get_yahoo_provider()
    try:
        bars = await provider.get_bars(
            symbol=inst.provider_symbol,
            exchange=inst.exchange,
            interval=interval,  # type: ignore[arg-type]
            range_=range_,
        )
        return [
            {
                "interval": interval,
                "open": float(b.open),
                "high": float(b.high),
                "low": float(b.low),
                "close": float(b.close),
                "volume": float(b.volume),
                "timestamp": b.time,
                "source": b.source,
                "data_status": b.data_status,
            }
            for b in bars
        ]
    except Exception as exc:
        logger.warning("History fetch failed for %s (%s): %s", inst.symbol, tf, exc)
        return []


def compute_movers(
    instruments: Sequence[MarketInstrument],
    limit: int = 8,
) -> MarketMoversOut:
    """Computes top gainers, losers, most active, and market breadth strictly from valid quotes."""
    valid = [
        i
        for i in instruments
        if i.last_value is not None and i.percentage_change is not None
    ]
    advancing = sum(1 for i in valid if float(i.percentage_change or 0) > 0)
    declining = sum(1 for i in valid if float(i.percentage_change or 0) < 0)
    unchanged = len(valid) - advancing - declining

    sorted_desc = sorted(valid, key=lambda i: float(i.percentage_change or 0), reverse=True)
    sorted_asc = sorted(valid, key=lambda i: float(i.percentage_change or 0))
    by_vol = sorted(
        [i for i in valid if i.volume is not None],
        key=lambda i: float(i.volume or 0),
        reverse=True,
    )

    return MarketMoversOut(
        gainers=[to_instrument_out(i) for i in sorted_desc[:limit]],
        losers=[to_instrument_out(i) for i in sorted_asc[:limit]],
        most_active=[to_instrument_out(i) for i in (by_vol[:limit] if by_vol else sorted_desc[:limit])],
        breadth=MarketBreadthOut(
            advancing=advancing,
            declining=declining,
            unchanged=unchanged,
            total_evaluated=len(valid),
        ),
    )


def compute_sector_performance(db: Session, market: Optional[str] = None) -> list[SectorPerformanceOut]:
    """Builds sector performance from sectoral indices + sector stock aggregates."""
    sectoral_indices = (
        db.query(MarketInstrument)
        .filter(
            MarketInstrument.instrument_type == "INDEX",
            MarketInstrument.sector.isnot(None),
            MarketInstrument.is_active == True,  # noqa: E712
        )
        .all()
    )
    stocks = (
        db.query(MarketInstrument)
        .filter(
            MarketInstrument.instrument_type == "EQUITY",
            MarketInstrument.sector.isnot(None),
            MarketInstrument.is_active == True,  # noqa: E712
        )
        .all()
    )

    if market:
        m = market.strip().upper()
        sectoral_indices = [i for i in sectoral_indices if i.market == m]
        stocks = [s for s in stocks if s.market == m]

    stock_counts: dict[tuple[str, str], list[MarketInstrument]] = {}
    for s in stocks:
        key = (s.market, str(s.sector))
        stock_counts.setdefault(key, []).append(s)

    seen_keys: set[tuple[str, str]] = set()
    out: list[SectorPerformanceOut] = []

    for idx in sectoral_indices:
        key = (idx.market, str(idx.sector))
        seen_keys.add(key)
        out.append(
            SectorPerformanceOut(
                sector=str(idx.sector),
                market=idx.market,
                index_symbol=idx.symbol,
                last_value=_to_float(idx.last_value),
                absolute_change=_to_float(idx.absolute_change),
                percentage_change=_to_float(idx.percentage_change),
                currency=idx.currency,
                market_status=_compute_market_status(idx.exchange, bool(idx.provider_symbol)),
                data_source=idx.data_source,
                data_type=idx.data_type,
                stock_count=len(stock_counts.get(key, [])),
            )
        )

    for (mkt, sec), sec_stocks in stock_counts.items():
        if (mkt, sec) in seen_keys:
            continue
        valid_pcts = [float(s.percentage_change) for s in sec_stocks if s.percentage_change is not None]
        avg_pct = round(sum(valid_pcts) / len(valid_pcts), 3) if valid_pcts else None
        out.append(
            SectorPerformanceOut(
                sector=sec,
                market=mkt,
                index_symbol=None,
                last_value=None,
                absolute_change=None,
                percentage_change=avg_pct,
                currency=sec_stocks[0].currency,
                market_status=_compute_market_status(sec_stocks[0].exchange, True),
                data_source="yahoo_finance" if valid_pcts else None,
                data_type="delayed" if valid_pcts else "unavailable",
                stock_count=len(sec_stocks),
            )
        )

    out.sort(key=lambda x: x.percentage_change if x.percentage_change is not None else -9999.0, reverse=True)
    return out


async def get_index_constituents(inst: MarketInstrument) -> ConstituentsResponseOut:
    """
    Returns index constituent data only when a licensed/valid upstream feed provides it.
    Never fabricates constituent weights or prices.
    """
    return ConstituentsResponseOut(
        symbol=inst.symbol,
        available=False,
        reason=(
            f"Constituent weights and full index basket for {inst.name} require a licensed "
            "index constituent feed. Live index quote and historical performance remain active."
        ),
        data_source=None,
        items=[],
        top_gainers=[],
        top_losers=[],
    )


async def search_global_instruments(
    db: Session,
    q: str,
    limit: int = 20,
) -> dict:
    """Searches stocks, indices, and crypto assets across local catalogue and Yahoo search."""
    term = q.strip()
    if not term:
        return {"query": "", "stocks": [], "indices": [], "crypto": []}

    pattern = f"%{term}%"
    matches = (
        db.query(MarketInstrument)
        .filter(
            MarketInstrument.is_active == True,  # noqa: E712
            or_(
                MarketInstrument.symbol.ilike(pattern),
                MarketInstrument.name.ilike(pattern),
                MarketInstrument.exchange.ilike(pattern),
                MarketInstrument.sector.ilike(pattern),
            ),
        )
        .limit(limit)
        .all()
    )

    indices = [to_instrument_out(m) for m in matches if m.instrument_type == "INDEX"]
    stocks = [to_instrument_out(m) for m in matches if m.instrument_type == "EQUITY"]

    crypto_assets = (
        db.query(Asset)
        .filter(
            Asset.is_enabled == True,  # noqa: E712
            Asset.market == "crypto",
            or_(Asset.symbol.ilike(pattern), Asset.name.ilike(pattern)),
        )
        .limit(10)
        .all()
    )
    crypto_out = [
        {
            "id": a.id,
            "symbol": a.symbol,
            "name": a.name,
            "exchange": a.exchange,
            "market": a.market,
            "quote_currency": a.quote_currency,
            "current_price": float(a.current_price),
            "change_24h": float(a.change_24h),
            "data_status": a.data_status,
        }
        for a in crypto_assets
    ]

    return {
        "query": term,
        "stocks": stocks,
        "indices": indices,
        "crypto": crypto_out,
    }
