"""Public models, abstract provider interface, and ProviderChain."""

from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import datetime
from decimal import Decimal
import logging
from typing import Literal, Optional, Sequence

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from market_data.exceptions import InvalidRequestError, MarketDataUnavailable, ProviderError
from market_data.market_hours import ensure_utc

logger = logging.getLogger(__name__)

DataStatus = Literal["live", "delayed", "historical", "demo"]
Interval = Literal["1m", "5m", "15m", "30m", "60m", "1h", "4h", "1d"]

SUPPORTED_INTERVALS: tuple[str, ...] = ("1m", "5m", "15m", "30m", "60m", "1h", "4h", "1d")
CRYPTO_INTERVALS: tuple[str, ...] = ("1m", "5m", "15m", "30m", "1h", "4h", "1d")

_KNOWN_QUOTES = ("USDT", "USDC", "FDUSD", "BUSD", "USD", "INR", "EUR", "GBP", "BTC", "ETH")


def parse_crypto_pair(symbol: str) -> tuple[str, str]:
    """
    Parses a crypto pair string such as 'BTC-USDT', 'BTC/USDT', or 'BTCUSDT'
    into (base_asset, quote_currency) without conflating USD and USDT.
    """
    clean = symbol.strip().upper().replace("/", "-")
    if not clean:
        raise InvalidRequestError("Crypto symbol cannot be empty.")

    if "-" in clean:
        parts = [p for p in clean.split("-") if p]
        if len(parts) != 2:
            raise InvalidRequestError(
                f"Invalid crypto symbol '{symbol}'. Expected format like 'BTC-USDT'."
            )
        return parts[0], parts[1]

    for quote in _KNOWN_QUOTES:
        if clean.endswith(quote) and len(clean) > len(quote):
            return clean[: -len(quote)], quote

    raise InvalidRequestError(
        f"Cannot infer base and quote currency from crypto symbol '{symbol}'. Use 'BASE-QUOTE' format (e.g. 'BTC-USDT')."
    )


def classify_crypto_ticker_status(
    observed_at_utc: datetime,
    now_utc: datetime,
    is_exchange_direct: bool = True,
) -> DataStatus:
    """
    Hard Rule 4 for crypto tickers:
    - 'live' ONLY for exchange-direct ticker/WS data observed within 10 seconds of now.
    - Older than 10 seconds or aggregator data -> 'delayed'.
    """
    if not is_exchange_direct:
        return "delayed"
    obs = ensure_utc(observed_at_utc)
    now = ensure_utc(now_utc)
    age = (now - obs).total_seconds()
    if -5.0 <= age <= 10.0:
        return "live"
    return "delayed"


class _ProvenanceModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    source: str
    data_status: DataStatus
    observed_at: datetime
    received_at: datetime

    @field_validator("observed_at", "received_at")
    @classmethod
    def _validate_utc_datetime(cls, v: datetime) -> datetime:
        return ensure_utc(v)


class AssetInfo(_ProvenanceModel):
    symbol: str
    name: str
    exchange: str
    market: str = "equity"
    base_asset: Optional[str] = None
    quote_currency: Optional[str] = None
    currency: str = "INR"
    instrument_type: str = "EQUITY"
    price_tick_size: Optional[Decimal] = None
    qty_step_size: Optional[Decimal] = None
    country: Optional[str] = None
    sector: Optional[str] = None
    industry: Optional[str] = None

    @model_validator(mode="after")
    def _sync_currency_fields(self) -> "AssetInfo":
        if self.quote_currency is None:
            object.__setattr__(self, "quote_currency", self.currency)
        elif self.currency == "INR" and self.quote_currency != "INR":
            object.__setattr__(self, "currency", self.quote_currency)
        return self


class Quote(_ProvenanceModel):
    symbol: str
    exchange: str
    market: str = "equity"
    base_asset: Optional[str] = None
    quote_currency: Optional[str] = None
    currency: str = "INR"
    price: Decimal
    bid: Optional[Decimal] = None
    ask: Optional[Decimal] = None
    previous_close: Optional[Decimal] = None
    change: Optional[Decimal] = None
    change_percent: Optional[Decimal] = None
    open: Optional[Decimal] = None
    high: Optional[Decimal] = None
    low: Optional[Decimal] = None
    volume: Optional[Decimal | int] = None
    week_52_high: Optional[Decimal] = None
    week_52_low: Optional[Decimal] = None
    market_cap: Optional[Decimal] = None

    @model_validator(mode="after")
    def _sync_currency_fields(self) -> "Quote":
        if self.quote_currency is None:
            object.__setattr__(self, "quote_currency", self.currency)
        elif self.currency == "INR" and self.quote_currency != "INR":
            object.__setattr__(self, "currency", self.quote_currency)
        return self


class Bar(_ProvenanceModel):
    time: datetime
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: Decimal | int = Decimal("0")
    exchange: str = ""
    is_closed: bool = True

    @field_validator("time")
    @classmethod
    def _validate_bar_time_utc(cls, v: datetime) -> datetime:
        return ensure_utc(v)


class MarketStatus(_ProvenanceModel):
    exchange: str
    market: str = "equity"
    is_open: bool
    session: str = Field(..., description="open | closed | pre_open | 24_7")
    as_of: datetime
    next_open: Optional[datetime] = None
    message: str = ""

    @field_validator("as_of", "next_open")
    @classmethod
    def _validate_status_dt_utc(cls, v: Optional[datetime]) -> Optional[datetime]:
        return ensure_utc(v) if v is not None else None


class MarketDataProvider(ABC):
    """Abstract adapter interface implemented by all market data sources."""

    name: str = "base"

    @abstractmethod
    async def search(self, query: str) -> list[AssetInfo]:
        ...

    @abstractmethod
    async def get_quote(self, symbol: str, exchange: str = "NSE") -> Quote:
        ...

    @abstractmethod
    async def get_bars(
        self,
        symbol: str,
        exchange: str = "NSE",
        interval: Interval = "1m",
        range_: str = "1d",
    ) -> list[Bar]:
        ...

    @abstractmethod
    async def get_market_status(self) -> MarketStatus:
        ...


class ProviderChain(MarketDataProvider):
    """
    Tries configured MarketDataProvider instances in priority order,
    falling through on provider failures and recording which source answered.
    Never mixes candles or quotes from different exchanges within one response.
    """

    name: str = "provider_chain"

    def __init__(self, providers: Sequence[MarketDataProvider]):
        if not providers:
            raise ValueError("ProviderChain requires at least one provider.")
        self.providers = list(providers)
        self.last_source: Optional[str] = None
        self.last_errors: list[str] = []

    async def _execute_chain(self, op_name: str, fn):
        errors: list[str] = []
        for provider in self.providers:
            try:
                result = await fn(provider)
                if isinstance(result, list):
                    if result:
                        exchanges = {
                            getattr(item, "exchange", "")
                            for item in result
                            if getattr(item, "exchange", "")
                        }
                        if len(exchanges) > 1 and op_name == "get_bars":
                            raise ProviderError(
                                f"{provider.name} returned mixed exchanges in get_bars: {exchanges}"
                            )
                        answered_source = result[0].source
                    else:
                        answered_source = provider.name
                else:
                    answered_source = result.source
                self.last_source = answered_source
                self.last_errors = errors
                return result
            except InvalidRequestError:
                raise
            except (ProviderError, Exception) as exc:
                msg = f"{provider.name}.{op_name} failed: {exc}"
                logger.warning(msg)
                errors.append(msg)

        self.last_source = None
        self.last_errors = errors
        raise MarketDataUnavailable(
            f"All market data providers failed for {op_name}: {'; '.join(errors)}"
        )

    async def search(self, query: str) -> list[AssetInfo]:
        return await self._execute_chain("search", lambda p: p.search(query))

    async def get_quote(self, symbol: str, exchange: str = "NSE") -> Quote:
        return await self._execute_chain("get_quote", lambda p: p.get_quote(symbol, exchange))

    async def get_quotes(
        self,
        symbols: Sequence[str],
        exchange: str = "NSE",
    ) -> dict[str, Quote]:
        """
        Fetches quotes for a list of symbols, preferring batch `get_quotes` on
        providers that support it, with fallthrough to per-symbol `get_quote`.
        """
        if not symbols:
            return {}
        errors: list[str] = []
        for provider in self.providers:
            batch_fn = getattr(provider, "get_quotes", None)
            if callable(batch_fn):
                try:
                    result = await batch_fn(symbols, exchange)
                    if result:
                        self.last_source = next(iter(result.values())).source
                        self.last_errors = errors
                        return result
                except InvalidRequestError:
                    raise
                except (ProviderError, Exception) as exc:
                    msg = f"{provider.name}.get_quotes failed: {exc}"
                    logger.warning(msg)
                    errors.append(msg)
                    continue

        out: dict[str, Quote] = {}
        for sym in symbols:
            out[sym] = await self.get_quote(sym, exchange)
        return out

    async def get_bars(
        self,
        symbol: str,
        exchange: str = "NSE",
        interval: Interval = "1m",
        range_: str = "1d",
    ) -> list[Bar]:
        return await self._execute_chain(
            "get_bars", lambda p: p.get_bars(symbol, exchange, interval, range_)
        )

    async def get_market_status(self) -> MarketStatus:
        return await self._execute_chain("get_market_status", lambda p: p.get_market_status())
