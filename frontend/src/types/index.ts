export type OrderSide = 'BUY' | 'SELL';
export type OrderType = 'MARKET' | 'LIMIT';
export type OrderStatus = 'PENDING' | 'FILLED' | 'PARTIALLY_FILLED' | 'CANCELLED' | 'REJECTED';
export type LedgerEntryType = 'DEPOSIT' | 'ORDER_BUY' | 'ORDER_SELL' | 'FEE' | 'REVERSAL';

export interface User {
  id: number;
  email: string;
  full_name?: string;
  status: string;
  created_at: string;
}

export interface Asset {
  id: number;
  symbol: string;
  name: string;
  asset_type: string;
  market: string;
  exchange: string;
  quote_currency: string;
  current_price: number;
  change_24h: number;
  high_24h: number;
  low_24h: number;
  volume_24h: number;
  data_status: string;
  last_updated_at: string;
}

export interface Bar {
  interval: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  timestamp: string;
  source?: string;
  data_status?: string;
  exchange?: string;
  is_closed?: boolean;
}

export interface MarketStatus {
  exchange: string;
  market?: string;
  is_open: boolean;
  session: string;
  as_of: string;
  next_open?: string | null;
  message: string;
  source: string;
  data_status: string;
  observed_at: string;
  received_at: string;
}

export interface CryptoPairQuote {
  asset_id?: number | null;
  symbol: string;
  name: string;
  base_asset: string;
  quote_currency: string;
  exchange: string;
  market: string;
  price: number;
  price_inr: number;
  bid?: number | null;
  ask?: number | null;
  bid_inr?: number | null;
  ask_inr?: number | null;
  previous_close?: number | null;
  change?: number | null;
  change_percent?: number | null;
  high?: number | null;
  low?: number | null;
  high_inr?: number | null;
  low_inr?: number | null;
  volume?: number | null;
  fx_rate_inr?: number;
  fx_source?: string;
  source: string;
  data_status: string;
  observed_at: string;
  received_at: string;
}

export interface Quote {
  id: number;
  asset_id: number;
  price: number;
  bid?: number;
  ask?: number;
  source: string;
  data_status: string;
  observed_at: string;
}

export interface CryptoTicker {
  symbol: string;
  price: number;
  quote_currency: string;
  source: string;
  fetched_at: string;
}

export interface Position {
  id: number;
  asset_id: number;
  symbol: string;
  name: string;
  exchange: string;
  market?: string;
  quote_currency?: string;
  quantity: number;
  average_cost: number;
  cost_basis: number;
  current_price: number;
  market_value: number;
  unrealized_pnl: number;
  unrealized_return_pct: number;
  realized_pnl: number;
}

export interface Allocation {
  symbol: string;
  name: string;
  market_value: number;
  percentage: number;
}

export interface PortfolioSummary {
  total_portfolio_value: number;
  available_cash: number;
  total_market_value: number;
  total_unrealized_pnl: number;
  total_unrealized_return_pct: number;
  total_realized_pnl: number;
  total_fees_paid: number;
  currency: string;
  positions: Position[];
  allocations: Allocation[];
  can_reset?: boolean;
  last_reset_at?: string | null;
  next_reset_at?: string | null;
  reset_cooldown_days?: number;
}

export interface Execution {
  id: number;
  order_id: number;
  quantity: number;
  price: number;
  fees: number;
  executed_at: string;
  execution_policy_version: string;
  market_data_reference?: string;
}

export interface Order {
  id: number;
  user_id: number;
  account_id: number;
  asset_id: number;
  asset_symbol?: string;
  asset_name?: string;
  asset_market?: string;
  quote_currency?: string;
  side: OrderSide;
  order_type: OrderType;
  quantity: number;
  limit_price?: number;
  filled_quantity: number;
  average_fill_price?: number;
  fees_paid: number;
  status: OrderStatus;
  rejection_reason?: string;
  idempotency_key?: string;
  created_at: string;
  updated_at: string;
  executions: Execution[];
}

export interface LedgerEntry {
  id: number;
  account_id: number;
  order_id?: number;
  entry_type: LedgerEntryType;
  currency: string;
  amount: number;
  resulting_balance: number;
  created_at: string;
  metadata_json?: string;
}

export interface JournalEntry {
  id: number;
  user_id: number;
  order_id?: number;
  asset_id?: number;
  asset_symbol?: string;
  thesis: string;
  planned_entry?: number;
  planned_stop?: number;
  planned_target?: number;
  exit_reason?: string;
  lesson_learned?: string;
  created_at: string;
  updated_at: string;
}

export interface AnalyticsSummary {
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate_pct: number;
  total_realized_pnl: number;
  total_fees_paid: number;
  net_pnl: number;
  largest_win: number;
  largest_loss: number;
}

export interface MarketInstrument {
  instrument_id: number;
  symbol: string;
  provider_symbol?: string | null;
  name: string;
  instrument_type: 'INDEX' | 'EQUITY' | string;
  exchange: string;
  market: 'IN' | 'US' | 'GLOBAL' | string;
  country: string;
  currency: string;
  category?: string | null;
  region?: string | null;
  sector?: string | null;
  industry?: string | null;
  market_cap_tier?: string | null;
  is_ticker_featured?: boolean;
  is_supported: boolean;
  is_tradable_virtual: boolean;
  asset_id?: number | null;

  last_value?: number | null;
  absolute_change?: number | null;
  percentage_change?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  previous_close?: number | null;
  volume?: number | null;
  market_cap?: number | null;
  week_52_high?: number | null;
  week_52_low?: number | null;

  timestamp?: string | null;
  market_status: string;
  data_source?: string | null;
  data_type: string;
  is_stale: boolean;
}

export interface IndexDetail {
  instrument: MarketInstrument;
  related_indices: MarketInstrument[];
  related_sectors: string[];
}

export interface StockDetail {
  instrument: MarketInstrument;
  related_stocks: MarketInstrument[];
}

export interface IndexCategory {
  category: string;
  count: number;
  supported_count: number;
}

export interface ConstituentsResponse {
  symbol: string;
  available: boolean;
  reason?: string | null;
  data_source?: string | null;
  items: Array<{
    symbol: string;
    name: string;
    weight?: number | null;
    last_value?: number | null;
    absolute_change?: number | null;
    percentage_change?: number | null;
    currency: string;
  }>;
  top_gainers: any[];
  top_losers: any[];
}

export interface PaginatedStocks {
  items: MarketInstrument[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  available_sectors: string[];
  available_exchanges: string[];
}

export interface MarketMovers {
  gainers: MarketInstrument[];
  losers: MarketInstrument[];
  most_active: MarketInstrument[];
  breadth: {
    advancing: number;
    declining: number;
    unchanged: number;
    total_evaluated: number;
  };
}

export interface SectorPerformance {
  sector: string;
  market: string;
  index_symbol?: string | null;
  last_value?: number | null;
  absolute_change?: number | null;
  percentage_change?: number | null;
  currency: string;
  market_status: string;
  data_source?: string | null;
  data_type: string;
  stock_count: number;
}

export interface ExchangeSessionStatus {
  exchange: string;
  is_open: boolean;
  session: string;
  message: string;
  next_open?: string | null;
}

export interface MarketOverview {
  ticker_indices: MarketInstrument[];
  indian_indices: MarketInstrument[];
  us_indices: MarketInstrument[];
  global_indices: MarketInstrument[];
  top_gainers: MarketInstrument[];
  top_losers: MarketInstrument[];
  most_active: MarketInstrument[];
  popular_stocks: MarketInstrument[];
  sector_performance: SectorPerformance[];
  market_statuses: Record<string, ExchangeSessionStatus>;
}

export interface GlobalSearchResults {
  query: string;
  stocks: MarketInstrument[];
  indices: MarketInstrument[];
  crypto: Array<{
    id: number;
    symbol: string;
    name: string;
    exchange: string;
    market: string;
    quote_currency: string;
    current_price: number;
    change_24h: number;
    data_status: string;
  }>;
}

export interface InstrumentWatchlistItem {
  id: number;
  instrument_id: number;
  instrument: MarketInstrument;
  created_at: string;
}

