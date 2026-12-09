"""Global Financial Markets Router: Overview, Indices, Stocks, Movers, Sectors, Search, Watchlist, and WebSocket."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import json
import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from market_data.market_hours import get_exchange_session_info
from app.database import SessionLocal, get_db
from app.dependencies import get_current_user
from app.models import InstrumentWatchlistItem, MarketInstrument, User
from app.schemas import (
    BarOut,
    ConstituentsResponseOut,
    GlobalSearchOut,
    IndexCategoryOut,
    IndexDetailOut,
    InstrumentWatchlistAdd,
    InstrumentWatchlistOut,
    MarketInstrumentOut,
    MarketMoversOut,
    MarketOverviewOut,
    PaginatedStocksOut,
    SectorPerformanceOut,
    StockDetailOut,
)
from app.services.global_markets import (
    compute_movers,
    compute_sector_performance,
    fetch_instrument_history,
    get_index_constituents,
    refresh_instruments_quotes,
    refresh_single_instrument_quote,
    search_global_instruments,
    to_instrument_out,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/markets", tags=["Global Markets"])


def _find_instrument_or_404(
    db: Session,
    symbol: str,
    instrument_type: Optional[str] = None,
    exchange: Optional[str] = None,
) -> MarketInstrument:
    clean = symbol.strip().upper()
    q = db.query(MarketInstrument).filter(
        MarketInstrument.is_active == True,  # noqa: E712
        or_(
            MarketInstrument.symbol == clean,
            MarketInstrument.provider_symbol == clean,
        ),
    )
    if instrument_type:
        q = q.filter(MarketInstrument.instrument_type == instrument_type)
    if exchange:
        q = q.filter(MarketInstrument.exchange == exchange.strip().upper())
    inst = q.first()
    if not inst:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Instrument '{symbol}' not found in catalogue.",
        )
    return inst


@router.get("/overview", response_model=MarketOverviewOut)
async def get_markets_overview(db: Session = Depends(get_db)):
    all_indices = (
        db.query(MarketInstrument)
        .filter(
            MarketInstrument.instrument_type == "INDEX",
            MarketInstrument.is_active == True,  # noqa: E712
        )
        .order_by(MarketInstrument.id.asc())
        .all()
    )
    all_stocks = (
        db.query(MarketInstrument)
        .filter(
            MarketInstrument.instrument_type == "EQUITY",
            MarketInstrument.is_active == True,  # noqa: E712
        )
        .order_by(MarketInstrument.id.asc())
        .all()
    )

    ticker_indices = [i for i in all_indices if i.is_ticker_featured]
    indian_indices = [i for i in all_indices if i.market == "IN"]
    us_indices = [i for i in all_indices if i.market == "US"]
    global_indices = [i for i in all_indices if i.market == "GLOBAL"]

    # Refresh featured/overview indices & top stocks in background-friendly batches
    overview_batch = list({i.id: i for i in (ticker_indices + us_indices + global_indices + indian_indices[:14])}.values())
    await refresh_instruments_quotes(db, overview_batch, batch_key="overview_indices")
    await refresh_instruments_quotes(db, all_stocks[:30], batch_key="overview_stocks")

    movers = compute_movers(all_stocks, limit=6)
    sectors = compute_sector_performance(db)

    def _ser_status(ex: str) -> dict:
        info = get_exchange_session_info(ex)
        return {
            "exchange": info["exchange"],
            "is_open": info["is_open"],
            "session": info["session"],
            "message": info["message"],
            "next_open": info["next_open"].isoformat() if info["next_open"] else None,
        }

    return MarketOverviewOut(
        ticker_indices=[to_instrument_out(i) for i in ticker_indices],
        indian_indices=[to_instrument_out(i) for i in indian_indices[:12]],
        us_indices=[to_instrument_out(i) for i in us_indices],
        global_indices=[to_instrument_out(i) for i in global_indices],
        top_gainers=movers.gainers,
        top_losers=movers.losers,
        most_active=movers.most_active,
        popular_stocks=[to_instrument_out(s) for s in all_stocks[:10]],
        sector_performance=sectors[:10],
        market_statuses={
            "NSE": _ser_status("NSE"),
            "BSE": _ser_status("BSE"),
            "NASDAQ": _ser_status("NASDAQ"),
            "NYSE": _ser_status("NYSE"),
            "CRYPTO": _ser_status("CRYPTO"),
        },
    )


@router.get("/indices/categories", response_model=List[IndexCategoryOut])
def get_index_categories(db: Session = Depends(get_db)):
    rows = (
        db.query(MarketInstrument)
        .filter(
            MarketInstrument.instrument_type == "INDEX",
            MarketInstrument.is_active == True,  # noqa: E712
        )
        .all()
    )
    counts: dict[str, tuple[int, int]] = {}
    for r in rows:
        cat = r.category or "Other"
        total, supp = counts.get(cat, (0, 0))
        counts[cat] = (total + 1, supp + (1 if r.provider_symbol else 0))
    return [
        IndexCategoryOut(category=cat, count=total, supported_count=supp)
        for cat, (total, supp) in sorted(counts.items())
    ]


@router.get("/indices", response_model=List[MarketInstrumentOut])
async def list_indices(
    market: Optional[str] = Query(None, description="IN | US | GLOBAL"),
    exchange: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    sort_by: str = Query("name", pattern="^(name|percentage_change|absolute_change|last_value)$"),
    sort_dir: str = Query("asc", pattern="^(asc|desc)$"),
    db: Session = Depends(get_db),
):
    query = db.query(MarketInstrument).filter(
        MarketInstrument.instrument_type == "INDEX",
        MarketInstrument.is_active == True,  # noqa: E712
    )
    if market and market.lower() != "all":
        query = query.filter(MarketInstrument.market == market.strip().upper())
    if exchange and exchange.lower() != "all":
        query = query.filter(MarketInstrument.exchange == exchange.strip().upper())
    if category and category.lower() != "all":
        query = query.filter(MarketInstrument.category.ilike(category.strip()))
    if q:
        pat = f"%{q.strip()}%"
        query = query.filter(or_(MarketInstrument.symbol.ilike(pat), MarketInstrument.name.ilike(pat)))

    rows = query.all()
    await refresh_instruments_quotes(db, rows, batch_key=f"indices:{market or 'all'}:{category or 'all'}")

    out = [to_instrument_out(r) for r in rows]
    reverse = sort_dir == "desc"
    if sort_by == "name":
        out.sort(key=lambda x: x.name.lower(), reverse=reverse)
    elif sort_by == "percentage_change":
        out.sort(key=lambda x: x.percentage_change if x.percentage_change is not None else -999999.0, reverse=reverse)
    elif sort_by == "absolute_change":
        out.sort(key=lambda x: x.absolute_change if x.absolute_change is not None else -999999.0, reverse=reverse)
    elif sort_by == "last_value":
        out.sort(key=lambda x: x.last_value if x.last_value is not None else -1.0, reverse=reverse)
    return out


@router.get("/indices/{symbol}/constituents", response_model=ConstituentsResponseOut)
async def get_index_constituents_endpoint(symbol: str, db: Session = Depends(get_db)):
    inst = _find_instrument_or_404(db, symbol, instrument_type="INDEX")
    return await get_index_constituents(inst)


@router.get("/indices/{symbol}", response_model=IndexDetailOut)
async def get_index_detail(symbol: str, db: Session = Depends(get_db)):
    inst = _find_instrument_or_404(db, symbol, instrument_type="INDEX")
    inst = await refresh_single_instrument_quote(db, inst)

    related = (
        db.query(MarketInstrument)
        .filter(
            MarketInstrument.instrument_type == "INDEX",
            MarketInstrument.market == inst.market,
            MarketInstrument.id != inst.id,
            MarketInstrument.is_active == True,  # noqa: E712
        )
        .limit(6)
        .all()
    )
    sectors = sorted(
        {
            str(r.sector)
            for r in db.query(MarketInstrument)
            .filter(
                MarketInstrument.instrument_type == "INDEX",
                MarketInstrument.market == inst.market,
                MarketInstrument.sector.isnot(None),
            )
            .all()
        }
    )
    return IndexDetailOut(
        instrument=to_instrument_out(inst),
        related_indices=[to_instrument_out(r) for r in related],
        related_sectors=sectors,
    )


@router.get("/stocks/search", response_model=List[MarketInstrumentOut])
async def search_stocks(
    q: str = Query(..., min_length=1),
    market: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
):
    pat = f"%{q.strip()}%"
    query = db.query(MarketInstrument).filter(
        MarketInstrument.instrument_type == "EQUITY",
        MarketInstrument.is_active == True,  # noqa: E712
        or_(
            MarketInstrument.symbol.ilike(pat),
            MarketInstrument.name.ilike(pat),
            MarketInstrument.sector.ilike(pat),
        ),
    )
    if market and market.lower() != "all":
        query = query.filter(MarketInstrument.market == market.strip().upper())
    rows = query.limit(limit).all()
    await refresh_instruments_quotes(db, rows, batch_key=f"stock_search:{q.strip().lower()}")
    return [to_instrument_out(r) for r in rows]


@router.get("/stocks", response_model=PaginatedStocksOut)
async def list_stocks(
    market: Optional[str] = Query(None, description="IN | US"),
    exchange: Optional[str] = Query(None),
    sector: Optional[str] = Query(None),
    cap: Optional[str] = Query(None, description="largecap | midcap | smallcap | microcap"),
    q: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    sort_by: str = Query("symbol", pattern="^(symbol|name|last_value|percentage_change)$"),
    sort_dir: str = Query("asc", pattern="^(asc|desc)$"),
    db: Session = Depends(get_db),
):
    base_q = db.query(MarketInstrument).filter(
        MarketInstrument.instrument_type == "EQUITY",
        MarketInstrument.is_active == True,  # noqa: E712
    )
    if market and market.lower() != "all":
        base_q = base_q.filter(MarketInstrument.market == market.strip().upper())

    all_for_facets = base_q.all()
    available_sectors = sorted({str(r.sector) for r in all_for_facets if r.sector})
    available_exchanges = sorted({str(r.exchange) for r in all_for_facets if r.exchange})

    filtered_q = base_q
    if exchange and exchange.lower() != "all":
        filtered_q = filtered_q.filter(MarketInstrument.exchange == exchange.strip().upper())
    if sector and sector.lower() != "all":
        filtered_q = filtered_q.filter(MarketInstrument.sector.ilike(sector.strip()))
    if cap and cap.lower() != "all":
        filtered_q = filtered_q.filter(MarketInstrument.market_cap_tier.ilike(cap.strip()))
    if q:
        pat = f"%{q.strip()}%"
        filtered_q = filtered_q.filter(or_(MarketInstrument.symbol.ilike(pat), MarketInstrument.name.ilike(pat)))

    rows = filtered_q.all()
    total = len(rows)
    total_pages = max(1, (total + page_size - 1) // page_size)
    offset = (page - 1) * page_size
    page_rows = rows[offset : offset + page_size]

    await refresh_instruments_quotes(db, page_rows, batch_key=f"stocks:{market or 'all'}:{page}")
    out = [to_instrument_out(r) for r in page_rows]

    reverse = sort_dir == "desc"
    if sort_by == "name":
        out.sort(key=lambda x: x.name.lower(), reverse=reverse)
    elif sort_by == "percentage_change":
        out.sort(key=lambda x: x.percentage_change if x.percentage_change is not None else -999999.0, reverse=reverse)
    elif sort_by == "last_value":
        out.sort(key=lambda x: x.last_value if x.last_value is not None else -1.0, reverse=reverse)
    else:
        out.sort(key=lambda x: x.symbol.lower(), reverse=reverse)

    return PaginatedStocksOut(
        items=out,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        available_sectors=available_sectors,
        available_exchanges=available_exchanges,
    )


@router.get("/stocks/{symbol}", response_model=StockDetailOut)
async def get_stock_detail(
    symbol: str,
    exchange: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    inst = _find_instrument_or_404(db, symbol, instrument_type="EQUITY", exchange=exchange)
    inst = await refresh_single_instrument_quote(db, inst)

    related = (
        db.query(MarketInstrument)
        .filter(
            MarketInstrument.instrument_type == "EQUITY",
            MarketInstrument.market == inst.market,
            MarketInstrument.id != inst.id,
            MarketInstrument.is_active == True,  # noqa: E712
        )
        .filter(
            MarketInstrument.sector == inst.sector if inst.sector else True
        )
        .limit(6)
        .all()
    )
    return StockDetailOut(
        instrument=to_instrument_out(inst),
        related_stocks=[to_instrument_out(r) for r in related],
    )


@router.get("/history/{symbol}", response_model=List[BarOut])
async def get_instrument_history(
    symbol: str,
    timeframe: str = Query("1M", pattern="^(1D|1W|1M|3M|6M|1Y|5Y|ALL|1d|1w|1m|3m|6m|1y|5y|all)$"),
    exchange: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    inst = _find_instrument_or_404(db, symbol, exchange=exchange)
    return await fetch_instrument_history(inst, timeframe=timeframe.upper())


@router.get("/movers", response_model=MarketMoversOut)
async def get_market_movers(
    market: Optional[str] = Query(None, description="IN | US"),
    exchange: Optional[str] = Query(None),
    sector: Optional[str] = Query(None),
    cap: Optional[str] = Query(None),
    limit: int = Query(10, ge=1, le=25),
    db: Session = Depends(get_db),
):
    query = db.query(MarketInstrument).filter(
        MarketInstrument.instrument_type == "EQUITY",
        MarketInstrument.is_active == True,  # noqa: E712
    )
    if market and market.lower() != "all":
        query = query.filter(MarketInstrument.market == market.strip().upper())
    if exchange and exchange.lower() != "all":
        query = query.filter(MarketInstrument.exchange == exchange.strip().upper())
    if sector and sector.lower() != "all":
        query = query.filter(MarketInstrument.sector.ilike(sector.strip()))
    if cap and cap.lower() != "all":
        query = query.filter(MarketInstrument.market_cap_tier.ilike(cap.strip()))

    rows = query.all()
    await refresh_instruments_quotes(db, rows[:40], batch_key=f"movers:{market or 'all'}:{exchange or 'all'}")
    return compute_movers(rows, limit=limit)


@router.get("/sectors", response_model=List[SectorPerformanceOut])
async def get_sector_performance(
    market: Optional[str] = Query(None, description="IN | US"),
    db: Session = Depends(get_db),
):
    sectoral = (
        db.query(MarketInstrument)
        .filter(
            MarketInstrument.instrument_type == "INDEX",
            MarketInstrument.sector.isnot(None),
            MarketInstrument.is_active == True,  # noqa: E712
        )
        .all()
    )
    await refresh_instruments_quotes(db, sectoral, batch_key=f"sectors:{market or 'all'}")
    return compute_sector_performance(db, market=market)


@router.get("/search", response_model=GlobalSearchOut)
async def global_market_search(
    q: str = Query(..., min_length=1),
    db: Session = Depends(get_db),
):
    return await search_global_instruments(db, q)


@router.get("/watchlist", response_model=List[InstrumentWatchlistOut])
async def get_instrument_watchlist(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = (
        db.query(InstrumentWatchlistItem)
        .join(MarketInstrument)
        .filter(InstrumentWatchlistItem.user_id == current_user.id)
        .order_by(InstrumentWatchlistItem.created_at.desc())
        .all()
    )
    instruments = [i.instrument for i in items if i.instrument is not None]
    await refresh_instruments_quotes(db, instruments, batch_key=f"watchlist:{current_user.id}")
    return [
        InstrumentWatchlistOut(
            id=i.id,
            instrument_id=i.instrument_id,
            instrument=to_instrument_out(i.instrument),
            created_at=i.created_at,
        )
        for i in items
        if i.instrument is not None
    ]


@router.post("/watchlist", response_model=InstrumentWatchlistOut, status_code=status.HTTP_201_CREATED)
def add_instrument_to_watchlist(
    req: InstrumentWatchlistAdd,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(MarketInstrument).filter(MarketInstrument.id == req.instrument_id).first()
    if not inst:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Instrument not found.")

    existing = (
        db.query(InstrumentWatchlistItem)
        .filter(
            InstrumentWatchlistItem.user_id == current_user.id,
            InstrumentWatchlistItem.instrument_id == req.instrument_id,
        )
        .first()
    )
    if existing:
        return InstrumentWatchlistOut(
            id=existing.id,
            instrument_id=existing.instrument_id,
            instrument=to_instrument_out(inst),
            created_at=existing.created_at,
        )

    item = InstrumentWatchlistItem(user_id=current_user.id, instrument_id=req.instrument_id)
    db.add(item)
    db.commit()
    db.refresh(item)
    return InstrumentWatchlistOut(
        id=item.id,
        instrument_id=item.instrument_id,
        instrument=to_instrument_out(inst),
        created_at=item.created_at,
    )


@router.delete("/watchlist/{instrument_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_instrument_from_watchlist(
    instrument_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = (
        db.query(InstrumentWatchlistItem)
        .filter(
            InstrumentWatchlistItem.user_id == current_user.id,
            InstrumentWatchlistItem.instrument_id == instrument_id,
        )
        .first()
    )
    if item:
        db.delete(item)
        db.commit()
    return None


@router.websocket("/ws")
async def markets_websocket(websocket: WebSocket):
    """
    WebSocket stream for live/delayed normalized quote updates on subscribed symbols.
    Client sends: {"action": "subscribe", "symbols": ["NIFTY50", "SP500", "RELIANCE"]}
    Server pushes: {"type": "quotes", "timestamp": "...", "items": [...]}
    """
    await websocket.accept()
    subscribed_symbols: list[str] = []

    async def _receiver():
        nonlocal subscribed_symbols
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
                if msg.get("action") == "subscribe" and isinstance(msg.get("symbols"), list):
                    subscribed_symbols = [str(s).strip().upper() for s in msg["symbols"][:30] if s]
            except json.JSONDecodeError:
                pass

    recv_task = asyncio.create_task(_receiver())
    try:
        while True:
            if subscribed_symbols:
                db = SessionLocal()
                try:
                    rows = (
                        db.query(MarketInstrument)
                        .filter(
                            MarketInstrument.symbol.in_(subscribed_symbols),
                            MarketInstrument.is_active == True,  # noqa: E712
                        )
                        .all()
                    )
                    await refresh_instruments_quotes(db, rows, batch_key="ws_stream")
                    payload = {
                        "type": "quotes",
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                        "items": [to_instrument_out(r).model_dump(mode="json") for r in rows],
                    }
                    await websocket.send_json(payload)
                finally:
                    db.close()
            await asyncio.sleep(15)
    except WebSocketDisconnect:
        pass
    finally:
        recv_task.cancel()
