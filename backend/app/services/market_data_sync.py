"""Adapter bridging the standalone `market_data` package with We Trade's SQLAlchemy backend."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from decimal import Decimal
import logging
import os
from pathlib import Path
import sys
import time
from typing import Optional

from sqlalchemy.orm import Session

# Ensure workspace root is importable (for `cd backend && uvicorn ...` deployments)
_REPO_ROOT = Path(__file__).resolve().parents[3]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from market_data import (  # noqa: E402
    Bar as MarketBar,
    InvalidRequestError,
    MarketDataUnavailable,
    MarketStatus,
    ProviderChain,
    Quote as MarketQuote,
    create_default_chain,
)
from market_data.market_hours import is_nse_market_open, next_nse_open_utc  # noqa: E402
from app.models import Asset, Bar, Quote  # noqa: E402

logger = logging.getLogger(__name__)

_chain: Optional[ProviderChain] = None
_bulk_sync_lock = asyncio.Lock()
_last_bulk_sync_at: float = 0.0

# Map frontend / legacy interval strings to market_data intervals & default lookback ranges
_INTERVAL_MAP: dict[str, tuple[str, str]] = {
    "1m": ("1m", "1d"),
    "5m": ("5m", "5d"),
    "15m": ("15m", "5d"),
    "30m": ("30m", "1mo"),
    "60m": ("60m", "1mo"),
    "1H": ("60m", "1mo"),
    "1h": ("60m", "1mo"),
    "1D": ("1d", "3mo"),
    "1d": ("1d", "3mo"),
}


def is_live_sync_enabled() -> bool:
    return os.getenv("MARKET_DATA_DISABLE_LIVE", "").strip().lower() not in {"1", "true", "yes"}


def get_market_data_chain() -> ProviderChain:
    global _chain
    if _chain is None:
        _chain = create_default_chain()
    return _chain


def set_market_data_chain(chain: Optional[ProviderChain]) -> None:
    global _chain, _last_bulk_sync_at
    _chain = chain
    _last_bulk_sync_at = 0.0


def _apply_quote_to_asset(db: Session, asset: Asset, mq: MarketQuote) -> None:
    asset.current_price = mq.price
    if mq.change_percent is not None:
        asset.change_24h = mq.change_percent
    if mq.high is not None:
        asset.high_24h = mq.high
    if mq.low is not None:
        asset.low_24h = mq.low
    if mq.volume is not None:
        asset.volume_24h = Decimal(str(mq.volume))
    asset.data_status = mq.data_status
    asset.last_updated_at = mq.observed_at

    # Persist Quote snapshot if newer than latest stored quote or source changed
    latest = (
        db.query(Quote)
        .filter(Quote.asset_id == asset.id)
        .order_by(Quote.observed_at.desc(), Quote.id.desc())
        .first()
    )
    should_insert = (
        latest is None
        or latest.source != mq.source
        or latest.data_status != mq.data_status
        or latest.price != mq.price
        or latest.observed_at != mq.observed_at
    )
    if should_insert:
        spread = (mq.price * Decimal("0.0005")).quantize(Decimal("0.0001"))
        db.add(
            Quote(
                asset_id=asset.id,
                price=mq.price,
                bid=mq.price - spread,
                ask=mq.price + spread,
                source=mq.source,
                data_status=mq.data_status,
                observed_at=mq.observed_at,
                received_at=mq.received_at,
            )
        )


async def sync_asset_quote(db: Session, asset: Asset) -> bool:
    """Refreshes a single Asset from `market_data` if enabled. Returns True on live update."""
    if not is_live_sync_enabled():
        return False

    chain = get_market_data_chain()
    try:
        mq = await chain.get_quote(asset.symbol, exchange=asset.exchange or "NSE")
        _apply_quote_to_asset(db, asset, mq)
        db.commit()
        db.refresh(asset)
        return True
    except (MarketDataUnavailable, InvalidRequestError, Exception) as exc:
        logger.warning("Failed to sync quote for %s (%s): %s", asset.symbol, asset.exchange, exc)
        db.rollback()
        return False


async def sync_assets_quotes(db: Session, assets: list[Asset]) -> None:
    """
    Refreshes a list of Assets via a single batch request (`ProviderChain.get_quotes`),
    protected by a singleflight lock and market-hours-aware cooldown (30s open / 300s closed).
    """
    global _last_bulk_sync_at
    if not is_live_sync_enabled() or not assets:
        return

    now_mono = time.monotonic()
    cooldown = 30.0 if is_nse_market_open() else 300.0
    has_demo_rows = any(a.data_status == "demo" for a in assets)
    if not has_demo_rows and _last_bulk_sync_at > 0 and (now_mono - _last_bulk_sync_at) < cooldown:
        return

    async with _bulk_sync_lock:
        now_mono = time.monotonic()
        has_demo_rows = any(a.data_status == "demo" for a in assets)
        if not has_demo_rows and _last_bulk_sync_at > 0 and (now_mono - _last_bulk_sync_at) < cooldown:
            return

        chain = get_market_data_chain()
        by_exchange: dict[str, list[Asset]] = {}
        for a in assets:
            ex = (a.exchange or "NSE").upper()
            by_exchange.setdefault(ex, []).append(a)

        updated_any = False
        for exchange, group in by_exchange.items():
            try:
                quotes_map = await chain.get_quotes([a.symbol for a in group], exchange=exchange)
                for asset in group:
                    mq = quotes_map.get(asset.symbol.upper())
                    if mq is not None:
                        _apply_quote_to_asset(db, asset, mq)
                        updated_any = True
            except Exception as exc:
                logger.warning("Batch quote sync failed for %s: %s", exchange, exc)

        if updated_any:
            db.commit()
            for a in assets:
                db.refresh(a)
            _last_bulk_sync_at = time.monotonic()


async def fetch_bars_for_asset(
    db: Session,
    asset: Asset,
    interval: str = "1D",
    range_override: Optional[str] = None,
    limit: int = 100,
) -> list[dict]:
    """
    Fetches real OHLCV bars from `market_data` and converts them to BarOut-compatible dicts.
    Falls back to stored DB Bar rows if upstream providers fail or live sync is disabled.
    """
    mapped = _INTERVAL_MAP.get(interval)
    if mapped is None:
        raise InvalidRequestError(
            f"Unsupported interval '{interval}'. Supported: {', '.join(_INTERVAL_MAP.keys())}"
        )
    md_interval, default_range = mapped
    target_range = range_override or default_range

    if is_live_sync_enabled():
        chain = get_market_data_chain()
        try:
            bars: list[MarketBar] = await chain.get_bars(
                symbol=asset.symbol,
                exchange=asset.exchange or "NSE",
                interval=md_interval,  # type: ignore[arg-type]
                range_=target_range,
            )
            sliced = bars[-limit:] if limit > 0 else bars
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
                for b in sliced
            ]
        except InvalidRequestError:
            raise
        except Exception as exc:
            logger.warning(
                "Falling back to stored bars for %s (%s): %s", asset.symbol, interval, exc
            )

    # DB fallback (used when offline or upstream unavailable)
    db_interval = "1D" if interval in {"1d", "1D"} else interval
    rows = (
        db.query(Bar)
        .filter(Bar.asset_id == asset.id, Bar.interval == db_interval)
        .order_by(Bar.timestamp.desc())
        .limit(limit)
        .all()
    )
    if not rows and db_interval != "1D":
        rows = (
            db.query(Bar)
            .filter(Bar.asset_id == asset.id)
            .order_by(Bar.timestamp.desc())
            .limit(limit)
            .all()
        )
    rows.reverse()
    return [
        {
            "interval": r.interval,
            "open": float(r.open),
            "high": float(r.high),
            "low": float(r.low),
            "close": float(r.close),
            "volume": float(r.volume),
            "timestamp": r.timestamp,
            "source": "db_fallback",
            "data_status": asset.data_status or "demo",
        }
        for r in rows
    ]


async def fetch_market_status() -> MarketStatus:
    """Fetches NSE market status via `market_data`, with deterministic IST fallback."""
    if is_live_sync_enabled():
        chain = get_market_data_chain()
        try:
            return await chain.get_market_status()
        except Exception as exc:
            logger.warning("Falling back to local IST clock for market status: %s", exc)

    now_utc = datetime.now(timezone.utc)
    is_open = is_nse_market_open(now_utc)
    return MarketStatus(
        exchange="NSE",
        is_open=is_open,
        session="open" if is_open else "closed",
        as_of=now_utc,
        next_open=None if is_open else next_nse_open_utc(now_utc),
        message=(
            "NSE regular cash session open (09:15-15:30 IST)."
            if is_open
            else "NSE regular cash session closed (Mon-Fri 09:15-15:30 IST)."
        ),
        source="local_market_hours",
        data_status="delayed" if is_open else "historical",
        observed_at=now_utc,
        received_at=now_utc,
    )
