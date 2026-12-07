"""Backend adapter bridging `market_data` crypto providers with FastAPI routes."""

from __future__ import annotations

import asyncio
from decimal import Decimal
import json
import logging
from pathlib import Path
import sys
import time
from typing import Optional

from fastapi import HTTPException, status
import httpx
from sqlalchemy.orm import Session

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
    create_crypto_chain,
    load_crypto_universe,
)
from app.config import settings  # noqa: E402
from app.models import Asset, Quote  # noqa: E402
from app.services.seed_data import ensure_crypto_assets_seeded  # noqa: E402

logger = logging.getLogger(__name__)

_crypto_chain: Optional[ProviderChain] = None
_custom_chain_set: bool = False
_fx_lock = asyncio.Lock()
_fx_cached_rate: Optional[Decimal] = None
_fx_cached_source: str = "yahoo_fx_inr"
_fx_cached_at: float = 0.0
_fx_override: Optional[Decimal] = None
_last_crypto_sync_at: float = 0.0
_universe_cache: Optional[tuple[float, list[dict]]] = None


def get_crypto_chain() -> ProviderChain:
    global _crypto_chain
    if _crypto_chain is None:
        _crypto_chain = create_crypto_chain()
    return _crypto_chain


def set_crypto_chain(chain: Optional[ProviderChain]) -> None:
    global _crypto_chain, _custom_chain_set, _last_crypto_sync_at, _universe_cache
    _crypto_chain = chain
    _custom_chain_set = chain is not None
    _last_crypto_sync_at = 0.0
    _universe_cache = None


def set_fx_rate_override(rate: Optional[Decimal]) -> None:
    global _fx_override, _fx_cached_at, _universe_cache
    _fx_override = rate
    _fx_cached_at = 0.0
    _universe_cache = None


async def get_usd_inr_rate() -> tuple[Decimal, str]:
    """
    Returns live/cached USD/INR rate from Yahoo Finance (`INR=X`) with 5-minute TTL cache
    and safe fallback to `settings.DEFAULT_USD_INR_RATE`. Never hits external network when a
    mocked test provider chain is active.
    """
    global _fx_cached_rate, _fx_cached_source, _fx_cached_at
    if _fx_override is not None:
        return _fx_override, "override_fx_inr"
    if _custom_chain_set:
        return Decimal(str(settings.DEFAULT_USD_INR_RATE)), "reference_fx_inr"

    now_mono = time.monotonic()
    if _fx_cached_rate is not None and (now_mono - _fx_cached_at) < 300.0:
        return _fx_cached_rate, _fx_cached_source

    async with _fx_lock:
        now_mono = time.monotonic()
        if _fx_cached_rate is not None and (now_mono - _fx_cached_at) < 300.0:
            return _fx_cached_rate, _fx_cached_source

        headers = {"User-Agent": "Mozilla/5.0 (compatible; WeTrade/1.0)"}
        for host in ("https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"):
            try:
                async with httpx.AsyncClient(timeout=4.0, headers=headers) as client:
                    resp = await client.get(f"{host}/v8/finance/chart/INR=X?interval=1d&range=1d")
                    if resp.status_code == 200:
                        payload = json.loads(resp.text, parse_float=Decimal)
                        meta = payload["chart"]["result"][0]["meta"]
                        raw = meta.get("regularMarketPrice")
                        if raw is not None:
                            rate = Decimal(str(raw))
                            if rate > 0:
                                _fx_cached_rate = rate.quantize(Decimal("0.0001"))
                                _fx_cached_source = "yahoo_fx_inr"
                                _fx_cached_at = time.monotonic()
                                return _fx_cached_rate, _fx_cached_source
            except Exception as exc:
                logger.debug("Yahoo FX INR=X fetch failed on %s: %s", host, exc)

        fallback = _fx_cached_rate or Decimal(str(settings.DEFAULT_USD_INR_RATE))
        _fx_cached_rate = fallback
        _fx_cached_source = "fallback_fx_inr"
        _fx_cached_at = time.monotonic()
        return fallback, _fx_cached_source


def _to_quote_dict(
    q: MarketQuote,
    fx_rate: Decimal,
    fx_source: str,
    name: Optional[str] = None,
    asset_id: Optional[int] = None,
) -> dict:
    def _conv(val: Optional[Decimal]) -> Optional[float]:
        if val is None:
            return None
        return float((val * fx_rate).quantize(Decimal("0.0001")))

    return {
        "asset_id": asset_id,
        "symbol": q.symbol,
        "name": name or q.symbol,
        "base_asset": q.base_asset or q.symbol.split("-")[0],
        "quote_currency": q.quote_currency or q.currency,
        "exchange": q.exchange,
        "market": q.market,
        "price": float(q.price),
        "price_inr": float((q.price * fx_rate).quantize(Decimal("0.0001"))),
        "bid": float(q.bid) if q.bid is not None else None,
        "ask": float(q.ask) if q.ask is not None else None,
        "bid_inr": _conv(q.bid),
        "ask_inr": _conv(q.ask),
        "previous_close": float(q.previous_close) if q.previous_close is not None else None,
        "change": float(q.change) if q.change is not None else None,
        "change_percent": float(q.change_percent) if q.change_percent is not None else None,
        "high": float(q.high) if q.high is not None else None,
        "low": float(q.low) if q.low is not None else None,
        "high_inr": _conv(q.high),
        "low_inr": _conv(q.low),
        "volume": float(q.volume) if q.volume is not None else None,
        "fx_rate_inr": float(fx_rate),
        "fx_source": fx_source,
        "source": q.source,
        "data_status": q.data_status,
        "observed_at": q.observed_at,
        "received_at": q.received_at,
    }


def _apply_crypto_quote_to_asset(db: Session, asset: Asset, mq: MarketQuote, fx_rate: Decimal) -> None:
    inr_price = (mq.price * fx_rate).quantize(Decimal("0.0001"))
    asset.quote_currency = "INR"
    asset.current_price = inr_price
    if mq.change_percent is not None:
        asset.change_24h = mq.change_percent.quantize(Decimal("0.0001"))
    if mq.high is not None:
        asset.high_24h = (mq.high * fx_rate).quantize(Decimal("0.0001"))
    if mq.low is not None:
        asset.low_24h = (mq.low * fx_rate).quantize(Decimal("0.0001"))
    if mq.volume is not None:
        asset.volume_24h = mq.volume.quantize(Decimal("0.01"))
    asset.data_status = mq.data_status
    asset.last_updated_at = mq.observed_at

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
        or latest.price != asset.current_price
        or latest.observed_at != mq.observed_at
    )
    if should_insert:
        spread = (inr_price * Decimal("0.0005")).quantize(Decimal("0.0001"))
        bid_val = (mq.bid * fx_rate).quantize(Decimal("0.0001")) if mq.bid is not None else (inr_price - spread)
        ask_val = (mq.ask * fx_rate).quantize(Decimal("0.0001")) if mq.ask is not None else (inr_price + spread)
        db.add(
            Quote(
                asset_id=asset.id,
                price=inr_price,
                bid=bid_val,
                ask=ask_val,
                source=mq.source,
                data_status=mq.data_status,
                observed_at=mq.observed_at,
                received_at=mq.received_at,
            )
        )


async def sync_crypto_asset_quote(db: Session, asset: Asset) -> bool:
    """Refresh a single crypto Asset row & INR-settled Quote snapshot from the crypto chain."""
    chain = get_crypto_chain()
    try:
        mq, fx_info = await asyncio.gather(
            chain.get_quote(asset.symbol, exchange=asset.exchange or "binance"),
            get_usd_inr_rate(),
        )
        fx_rate, _ = fx_info
        _apply_crypto_quote_to_asset(db, asset, mq, fx_rate)
        db.commit()
        db.refresh(asset)
        return True
    except (MarketDataUnavailable, InvalidRequestError, Exception) as exc:
        logger.warning("Failed to sync crypto quote for %s: %s", asset.symbol, exc)
        db.rollback()
        return False


async def sync_crypto_assets_quotes(db: Session, assets: list[Asset]) -> None:
    """Batch-refresh a list of crypto Assets from the crypto provider chain with 15s cooldown."""
    global _last_crypto_sync_at
    if not assets:
        return
    now_mono = time.monotonic()
    has_non_inr = any(a.quote_currency != "INR" or a.data_status == "demo" for a in assets)
    if not _custom_chain_set and not has_non_inr and _last_crypto_sync_at > 0 and (now_mono - _last_crypto_sync_at) < 15.0:
        return

    chain = get_crypto_chain()
    try:
        quotes_map, fx_info = await asyncio.gather(
            chain.get_quotes([a.symbol for a in assets], exchange="binance"),
            get_usd_inr_rate(),
        )
        fx_rate, _ = fx_info
        for asset in assets:
            mq = quotes_map.get(asset.symbol)
            if mq is not None:
                _apply_crypto_quote_to_asset(db, asset, mq, fx_rate)
        db.commit()
        _last_crypto_sync_at = time.monotonic()
    except (MarketDataUnavailable, InvalidRequestError, Exception) as exc:
        logger.warning("Failed batch crypto sync: %s", exc)
        db.rollback()


async def fetch_crypto_universe_quotes(db: Optional[Session] = None) -> list[dict]:
    global _universe_cache
    now_mono = time.monotonic()
    if not _custom_chain_set and _universe_cache is not None and (now_mono - _universe_cache[0]) < 15.0:
        return _universe_cache[1]

    universe = load_crypto_universe()
    symbols = [a.symbol for a in universe]
    names_by_sym = {a.symbol: a.name for a in universe}
    chain = get_crypto_chain()
    try:
        quotes_map, fx_info = await asyncio.gather(
            chain.get_quotes(symbols, exchange="binance"),
            get_usd_inr_rate(),
        )
    except InvalidRequestError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except MarketDataUnavailable as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))

    fx_rate, fx_source = fx_info
    asset_map: dict[str, Asset] = {}
    if db is not None:
        asset_map = ensure_crypto_assets_seeded(db)
        for sym, mq in quotes_map.items():
            db_asset = asset_map.get(sym)
            if db_asset is not None:
                _apply_crypto_quote_to_asset(db, db_asset, mq, fx_rate)
        db.commit()

    out: list[dict] = []
    for asset in universe:
        q = quotes_map.get(asset.symbol)
        if q is not None:
            db_asset = asset_map.get(asset.symbol)
            out.append(
                _to_quote_dict(
                    q,
                    fx_rate=fx_rate,
                    fx_source=fx_source,
                    name=names_by_sym.get(asset.symbol),
                    asset_id=db_asset.id if db_asset is not None else None,
                )
            )
    if not _custom_chain_set:
        _universe_cache = (time.monotonic(), out)
    return out


async def fetch_crypto_pair_quote(symbol: str, db: Optional[Session] = None) -> dict:
    universe_names = {a.symbol: a.name for a in load_crypto_universe()}
    chain = get_crypto_chain()
    try:
        q, fx_info = await asyncio.gather(
            chain.get_quote(symbol, exchange="binance"),
            get_usd_inr_rate(),
        )
    except InvalidRequestError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except MarketDataUnavailable as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))

    fx_rate, fx_source = fx_info
    asset_id: Optional[int] = None
    if db is not None:
        asset_map = ensure_crypto_assets_seeded(db)
        db_asset = asset_map.get(q.symbol)
        if db_asset is not None:
            _apply_crypto_quote_to_asset(db, db_asset, q, fx_rate)
            db.commit()
            asset_id = db_asset.id
    return _to_quote_dict(
        q,
        fx_rate=fx_rate,
        fx_source=fx_source,
        name=universe_names.get(q.symbol),
        asset_id=asset_id,
    )


async def fetch_crypto_bars(
    symbol: str,
    interval: str = "1m",
    range_: str = "1d",
    limit: int = 120,
) -> list[dict]:
    chain = get_crypto_chain()
    try:
        bars: list[MarketBar] = await chain.get_bars(
            symbol=symbol,
            exchange="binance",
            interval=interval,  # type: ignore[arg-type]
            range_=range_,
        )
    except InvalidRequestError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except MarketDataUnavailable as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))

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
            "exchange": b.exchange,
            "is_closed": b.is_closed,
        }
        for b in sliced
    ]


async def fetch_crypto_market_status() -> MarketStatus:
    chain = get_crypto_chain()
    try:
        return await chain.get_market_status()
    except MarketDataUnavailable as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))
