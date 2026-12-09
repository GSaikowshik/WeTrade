from datetime import datetime
from decimal import Decimal
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict
from app.models import OrderSide, OrderType, OrderStatus, LedgerEntryType

# Auth & User
class UserRegister(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6)
    full_name: Optional[str] = None

class UserLogin(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    email: str
    full_name: Optional[str] = None

class UserOut(BaseModel):
    id: int
    email: str
    full_name: Optional[str] = None
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

# Assets & Market Data
class AssetOut(BaseModel):
    id: int
    symbol: str
    name: str
    asset_type: str
    market: str
    exchange: str
    quote_currency: str
    current_price: float
    change_24h: float
    high_24h: float
    low_24h: float
    volume_24h: float
    data_status: str
    last_updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

class QuoteOut(BaseModel):
    id: int
    asset_id: int
    price: float
    bid: Optional[float] = None
    ask: Optional[float] = None
    source: str
    data_status: str
    observed_at: datetime

    model_config = ConfigDict(from_attributes=True)

class BarOut(BaseModel):
    interval: str
    open: float
    high: float
    low: float
    close: float
    volume: float
    timestamp: datetime
    source: Optional[str] = None
    data_status: Optional[str] = None
    exchange: Optional[str] = None
    is_closed: Optional[bool] = None

    model_config = ConfigDict(from_attributes=True)

class MarketStatusOut(BaseModel):
    exchange: str
    market: str = "equity"
    is_open: bool
    session: str
    as_of: datetime
    next_open: Optional[datetime] = None
    message: str
    source: str
    data_status: str
    observed_at: datetime
    received_at: datetime

# Crypto Market Data (Binance Public Spot)
class CryptoTickerOut(BaseModel):
    symbol: str
    price: float
    quote_currency: str = "USDT"
    source: str = "binance_public_spot"
    fetched_at: datetime = Field(
        ...,
        description="UTC timestamp when this price was fetched by our server (not an exchange trade event timestamp)."
    )

class CryptoPairQuoteOut(BaseModel):
    asset_id: Optional[int] = None
    symbol: str
    name: str
    base_asset: str
    quote_currency: str
    exchange: str
    market: str = "crypto"
    price: float
    price_inr: float
    bid: Optional[float] = None
    ask: Optional[float] = None
    bid_inr: Optional[float] = None
    ask_inr: Optional[float] = None
    previous_close: Optional[float] = None
    change: Optional[float] = None
    change_percent: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    high_inr: Optional[float] = None
    low_inr: Optional[float] = None
    volume: Optional[float] = None
    fx_rate_inr: float
    fx_source: str = "yahoo_fx_inr"
    source: str
    data_status: str
    observed_at: datetime
    received_at: datetime

class WatchlistAdd(BaseModel):
    asset_id: int

class WatchlistOut(BaseModel):
    id: int
    asset_id: int
    asset: AssetOut
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

# Orders
class OrderCreate(BaseModel):
    asset_id: int
    side: OrderSide
    order_type: OrderType
    quantity: Decimal = Field(..., gt=0)
    limit_price: Optional[Decimal] = Field(None, gt=0)
    idempotency_key: Optional[str] = None

class ExecutionOut(BaseModel):
    id: int
    order_id: int
    quantity: float
    price: float
    fees: float
    executed_at: datetime
    execution_policy_version: str
    market_data_reference: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

class OrderOut(BaseModel):
    id: int
    user_id: int
    account_id: int
    asset_id: int
    asset_symbol: Optional[str] = None
    asset_name: Optional[str] = None
    asset_market: Optional[str] = None
    quote_currency: Optional[str] = None
    side: OrderSide
    order_type: OrderType
    quantity: float
    limit_price: Optional[float] = None
    filled_quantity: float
    average_fill_price: Optional[float] = None
    fees_paid: float
    status: OrderStatus
    rejection_reason: Optional[str] = None
    idempotency_key: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    executions: List[ExecutionOut] = []

    model_config = ConfigDict(from_attributes=True)

# Ledger & Account
class LedgerEntryOut(BaseModel):
    id: int
    account_id: int
    order_id: Optional[int] = None
    entry_type: LedgerEntryType
    currency: str
    amount: float
    resulting_balance: float
    created_at: datetime
    metadata_json: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

class AccountOut(BaseModel):
    id: int
    user_id: int
    base_currency: str
    cash_balance: float
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

# Positions & Portfolio
class PositionOut(BaseModel):
    id: int
    asset_id: int
    symbol: str
    name: str
    exchange: str
    market: str = "IN"
    quote_currency: str = "INR"
    quantity: float
    average_cost: float
    cost_basis: float
    current_price: float
    market_value: float
    unrealized_pnl: float
    unrealized_return_pct: float
    realized_pnl: float

class PortfolioSummaryOut(BaseModel):
    total_portfolio_value: float
    available_cash: float
    total_market_value: float
    total_unrealized_pnl: float
    total_unrealized_return_pct: float
    total_realized_pnl: float
    total_fees_paid: float
    currency: str = "INR"
    positions: List[PositionOut]
    allocations: List[dict]
    can_reset: bool = True
    last_reset_at: Optional[datetime] = None
    next_reset_at: Optional[datetime] = None
    reset_cooldown_days: int = 7

# Trade Journal
class JournalCreate(BaseModel):
    order_id: Optional[int] = None
    asset_id: Optional[int] = None
    thesis: str = Field(..., min_length=3)
    planned_entry: Optional[Decimal] = None
    planned_stop: Optional[Decimal] = None
    planned_target: Optional[Decimal] = None
    exit_reason: Optional[str] = None
    lesson_learned: Optional[str] = None

class JournalUpdate(BaseModel):
    thesis: Optional[str] = None
    planned_entry: Optional[Decimal] = None
    planned_stop: Optional[Decimal] = None
    planned_target: Optional[Decimal] = None
    exit_reason: Optional[str] = None
    lesson_learned: Optional[str] = None

class JournalOut(BaseModel):
    id: int
    user_id: int
    order_id: Optional[int] = None
    asset_id: Optional[int] = None
    asset_symbol: Optional[str] = None
    thesis: str
    planned_entry: Optional[float] = None
    planned_stop: Optional[float] = None
    planned_target: Optional[float] = None
    exit_reason: Optional[str] = None
    lesson_learned: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

# Analytics
class AnalyticsSummaryOut(BaseModel):
    total_trades: int
    winning_trades: int
    losing_trades: int
    win_rate_pct: float
    total_realized_pnl: float
    total_fees_paid: float
    net_pnl: float
    largest_win: float
    largest_loss: float


# Global Markets Normalized Models
class MarketInstrumentOut(BaseModel):
    instrument_id: int
    symbol: str
    provider_symbol: Optional[str] = None
    name: str
    instrument_type: str
    exchange: str
    market: str
    country: str
    currency: str
    category: Optional[str] = None
    region: Optional[str] = None
    sector: Optional[str] = None
    industry: Optional[str] = None
    market_cap_tier: Optional[str] = None
    is_ticker_featured: bool = False
    is_supported: bool = True
    is_tradable_virtual: bool = False
    asset_id: Optional[int] = None

    last_value: Optional[float] = None
    absolute_change: Optional[float] = None
    percentage_change: Optional[float] = None
    open: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    previous_close: Optional[float] = None
    volume: Optional[float] = None
    market_cap: Optional[float] = None
    week_52_high: Optional[float] = None
    week_52_low: Optional[float] = None

    timestamp: Optional[datetime] = None
    market_status: str = "unknown"
    data_source: Optional[str] = None
    data_type: str = "unavailable"
    is_stale: bool = False


class IndexDetailOut(BaseModel):
    instrument: MarketInstrumentOut
    related_indices: List[MarketInstrumentOut] = []
    related_sectors: List[str] = []


class StockDetailOut(BaseModel):
    instrument: MarketInstrumentOut
    related_stocks: List[MarketInstrumentOut] = []


class IndexCategoryOut(BaseModel):
    category: str
    count: int
    supported_count: int


class ConstituentItemOut(BaseModel):
    symbol: str
    name: str
    weight: Optional[float] = None
    last_value: Optional[float] = None
    absolute_change: Optional[float] = None
    percentage_change: Optional[float] = None
    currency: str = "INR"


class ConstituentsResponseOut(BaseModel):
    symbol: str
    available: bool
    reason: Optional[str] = None
    data_source: Optional[str] = None
    items: List[ConstituentItemOut] = []
    top_gainers: List[ConstituentItemOut] = []
    top_losers: List[ConstituentItemOut] = []


class PaginatedStocksOut(BaseModel):
    items: List[MarketInstrumentOut]
    total: int
    page: int
    page_size: int
    total_pages: int
    available_sectors: List[str] = []
    available_exchanges: List[str] = []


class MarketBreadthOut(BaseModel):
    advancing: int
    declining: int
    unchanged: int
    total_evaluated: int


class MarketMoversOut(BaseModel):
    gainers: List[MarketInstrumentOut]
    losers: List[MarketInstrumentOut]
    most_active: List[MarketInstrumentOut]
    breadth: MarketBreadthOut


class SectorPerformanceOut(BaseModel):
    sector: str
    market: str
    index_symbol: Optional[str] = None
    last_value: Optional[float] = None
    absolute_change: Optional[float] = None
    percentage_change: Optional[float] = None
    currency: str = "INR"
    market_status: str = "unknown"
    data_source: Optional[str] = None
    data_type: str = "unavailable"
    stock_count: int = 0


class MarketOverviewOut(BaseModel):
    ticker_indices: List[MarketInstrumentOut]
    indian_indices: List[MarketInstrumentOut]
    us_indices: List[MarketInstrumentOut]
    global_indices: List[MarketInstrumentOut]
    top_gainers: List[MarketInstrumentOut]
    top_losers: List[MarketInstrumentOut]
    most_active: List[MarketInstrumentOut]
    popular_stocks: List[MarketInstrumentOut]
    sector_performance: List[SectorPerformanceOut]
    market_statuses: dict[str, dict]


class GlobalSearchOut(BaseModel):
    query: str
    stocks: List[MarketInstrumentOut]
    indices: List[MarketInstrumentOut]
    crypto: List[dict]


class InstrumentWatchlistAdd(BaseModel):
    instrument_id: int


class InstrumentWatchlistOut(BaseModel):
    id: int
    instrument_id: int
    instrument: MarketInstrumentOut
    created_at: datetime
