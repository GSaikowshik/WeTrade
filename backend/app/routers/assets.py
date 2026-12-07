from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_
from app.database import get_db
from app.models import Asset, Quote, WatchlistItem, User
from app.schemas import AssetOut, QuoteOut, BarOut, MarketStatusOut, WatchlistAdd, WatchlistOut
from app.dependencies import get_current_user
from app.services.market_data_sync import (
    fetch_bars_for_asset,
    fetch_market_status,
    sync_asset_quote,
    sync_assets_quotes,
)
from app.services.crypto_market_sync import (
    fetch_crypto_bars,
    sync_crypto_asset_quote,
)

router = APIRouter(tags=["Assets & Watchlist"])

@router.get("/assets/market-status", response_model=MarketStatusOut)
async def get_market_status():
    ms = await fetch_market_status()
    return MarketStatusOut(
        exchange=ms.exchange,
        is_open=ms.is_open,
        session=ms.session,
        as_of=ms.as_of,
        next_open=ms.next_open,
        message=ms.message,
        source=ms.source,
        data_status=ms.data_status,
        observed_at=ms.observed_at,
        received_at=ms.received_at,
    )

@router.get("/assets", response_model=List[AssetOut])
async def list_assets(
    query: Optional[str] = Query(None, description="Search by symbol or company name"),
    exchange: Optional[str] = Query(None, description="Filter by exchange (e.g. NSE)"),
    market: Optional[str] = Query(None, description="Filter by market ('IN', 'crypto', or 'all')"),
    db: Session = Depends(get_db)
):
    q = db.query(Asset).filter(Asset.is_enabled == True)
    if market:
        m = market.strip().lower()
        if m != "all":
            q = q.filter(Asset.market.ilike(m))
    elif not exchange:
        q = q.filter(Asset.market != "crypto")
    if query:
        search = f"%{query.strip()}%"
        q = q.filter(or_(Asset.symbol.ilike(search), Asset.name.ilike(search)))
    if exchange:
        q = q.filter(Asset.exchange.ilike(exchange.strip()))
    assets = q.order_by(Asset.symbol.asc()).all()
    equity_assets = [a for a in assets if a.market != "crypto"]
    if equity_assets:
        await sync_assets_quotes(db, equity_assets)
    return assets

@router.get("/assets/{asset_id}", response_model=AssetOut)
async def get_asset(asset_id: int, db: Session = Depends(get_db)):
    asset = db.query(Asset).filter(Asset.id == asset_id, Asset.is_enabled == True).first()
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")
    if asset.market == "crypto":
        await sync_crypto_asset_quote(db, asset)
    else:
        await sync_asset_quote(db, asset)
    return asset

@router.get("/assets/{asset_id}/quotes", response_model=List[QuoteOut])
async def get_asset_quotes(asset_id: int, limit: int = 20, db: Session = Depends(get_db)):
    asset = db.query(Asset).filter(Asset.id == asset_id, Asset.is_enabled == True).first()
    if asset:
        if asset.market == "crypto":
            await sync_crypto_asset_quote(db, asset)
        else:
            await sync_asset_quote(db, asset)
    quotes = db.query(Quote).filter(Quote.asset_id == asset_id).order_by(Quote.observed_at.desc(), Quote.id.desc()).limit(limit).all()
    return quotes

@router.get("/assets/{asset_id}/bars", response_model=List[BarOut])
async def get_asset_bars(
    asset_id: int,
    interval: str = Query("1D", pattern="^(1m|5m|15m|30m|60m|1H|1h|1D|1d|4h)$"),
    range_: Optional[str] = Query(None, alias="range"),
    limit: int = 100,
    db: Session = Depends(get_db)
):
    asset = db.query(Asset).filter(Asset.id == asset_id, Asset.is_enabled == True).first()
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")
    try:
        if asset.market == "crypto":
            norm_interval = "1h" if interval in ("60m", "1H") else ("1d" if interval == "1D" else interval)
            return await fetch_crypto_bars(
                symbol=asset.symbol,
                interval=norm_interval,
                range_=range_ or ("1d" if norm_interval == "1m" else "30d"),
                limit=limit,
            )
        return await fetch_bars_for_asset(
            db=db,
            asset=asset,
            interval=interval,
            range_override=range_,
            limit=limit,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

@router.get("/watchlist", response_model=List[WatchlistOut])
def get_user_watchlist(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    items = db.query(WatchlistItem).join(Asset).filter(
        WatchlistItem.user_id == current_user.id
    ).order_by(WatchlistItem.created_at.desc()).all()
    return items

@router.post("/watchlist", response_model=WatchlistOut, status_code=status.HTTP_201_CREATED)
def add_to_watchlist(
    req: WatchlistAdd,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    asset = db.query(Asset).filter(Asset.id == req.asset_id).first()
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")

    existing = db.query(WatchlistItem).filter(
        WatchlistItem.user_id == current_user.id,
        WatchlistItem.asset_id == req.asset_id
    ).first()
    if existing:
        return existing

    item = WatchlistItem(user_id=current_user.id, asset_id=req.asset_id)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item

@router.delete("/watchlist/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_from_watchlist(
    asset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(WatchlistItem).filter(
        WatchlistItem.user_id == current_user.id,
        WatchlistItem.asset_id == asset_id
    ).first()
    if item:
        db.delete(item)
        db.commit()
    return None
