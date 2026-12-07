from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.database import get_db
from app.schemas import BarOut, CryptoPairQuoteOut, CryptoTickerOut, MarketStatusOut
from app.services.crypto import crypto_service
from app.services.crypto_market_sync import (
    fetch_crypto_bars,
    fetch_crypto_market_status,
    fetch_crypto_pair_quote,
    fetch_crypto_universe_quotes,
)

router = APIRouter(prefix="/crypto", tags=["Cryptocurrency Market Data"])

@router.get(
    "/tickers",
    response_model=List[CryptoTickerOut],
    summary="Get All Supported Crypto Tickers",
    description="Concurrently fetches current spot market prices for all supported cryptocurrency pairs (BTCUSDT, ETHUSDT, SOLUSDT) from Binance public Spot API."
)
async def get_all_crypto_tickers() -> List[CryptoTickerOut]:
    return await crypto_service.fetch_all_supported_tickers()

@router.get(
    "/ticker",
    response_model=CryptoTickerOut,
    summary="Get Single Crypto Ticker",
    description="Fetches current spot market price for a specified supported cryptocurrency pair from Binance public Spot API."
)
async def get_crypto_ticker(
    symbol: str = Query(..., description="Cryptocurrency symbol (e.g. BTCUSDT, ETHUSDT, SOLUSDT)")
) -> CryptoTickerOut:
    return await crypto_service.fetch_ticker(symbol)

@router.get(
    "/universe",
    response_model=List[CryptoPairQuoteOut],
    summary="Get Crypto Universe Quotes",
    description="Fetches 24h crypto quotes across the configured 7-pair universe using Binance -> Coinbase -> Kraken fallback chain."
)
async def get_crypto_universe(db: Session = Depends(get_db)):
    return await fetch_crypto_universe_quotes(db=db)

@router.get(
    "/quote",
    response_model=CryptoPairQuoteOut,
    summary="Get Crypto Pair Quote",
    description="Fetches latest crypto ticker quote (e.g. BTC-USDT) via the multi-exchange market_data chain."
)
async def get_crypto_pair_quote(
    symbol: str = Query(..., description="Canonical crypto pair (e.g. BTC-USDT, ETH-USDT)"),
    db: Session = Depends(get_db),
):
    return await fetch_crypto_pair_quote(symbol, db=db)

@router.get(
    "/bars",
    response_model=List[BarOut],
    summary="Get Crypto Historical Bars",
    description="Fetches OHLCV candles from a single exchange via Binance -> Coinbase -> Kraken without cross-exchange mixing."
)
async def get_crypto_bars(
    symbol: str = Query(..., description="Canonical crypto pair (e.g. BTC-USDT)"),
    interval: str = Query("1m", pattern="^(1m|5m|15m|30m|1h|4h|1d)$"),
    range_: str = Query("1d", alias="range"),
    limit: int = Query(120, ge=1, le=1000),
):
    return await fetch_crypto_bars(symbol=symbol, interval=interval, range_=range_, limit=limit)

@router.get(
    "/market-status",
    response_model=MarketStatusOut,
    summary="Get 24/7 Crypto Market Status",
)
async def get_crypto_market_status():
    ms = await fetch_crypto_market_status()
    return MarketStatusOut(
        exchange=ms.exchange,
        market=ms.market,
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

