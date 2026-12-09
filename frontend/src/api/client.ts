import {
  User,
  Asset,
  Bar,
  Quote,
  PortfolioSummary,
  Order,
  LedgerEntry,
  Execution,
  JournalEntry,
  AnalyticsSummary,
  OrderSide,
  OrderType,
  CryptoTicker,
  CryptoPairQuote,
  MarketStatus,
  MarketOverview,
  MarketInstrument,
  IndexDetail,
  IndexCategory,
  ConstituentsResponse,
  PaginatedStocks,
  StockDetail,
  MarketMovers,
  SectorPerformance,
  GlobalSearchResults,
  InstrumentWatchlistItem
} from '../types';

const RAW_API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
const API_BASE = RAW_API_URL
  ? RAW_API_URL.endsWith('/api/v1')
    ? RAW_API_URL
    : `${RAW_API_URL.replace(/\/+$/, '')}/api/v1`
  : import.meta.env.DEV
    ? '/api/v1'
    : 'https://wetrade-a27c.onrender.com/api/v1';

class ApiClient {
  private token: string | null = null;
  private pendingGets = new Map<string, Promise<unknown>>();

  constructor() {
    this.token = localStorage.getItem('wetrade_token');
  }

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('wetrade_token', token);
    } else {
      localStorage.removeItem('wetrade_token');
    }
  }

  getToken(): string | null {
    return this.token;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const method = (options.method || 'GET').toUpperCase();
    const dedupeKey = method === 'GET' ? `${this.token || 'anon'}:${endpoint}` : null;

    if (dedupeKey) {
      const existing = this.pendingGets.get(dedupeKey);
      if (existing) {
        return existing as Promise<T>;
      }
    }

    const execute = async (): Promise<T> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string>),
      };

      if (this.token) {
        headers['Authorization'] = `Bearer ${this.token}`;
      }

      const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
      });

      if (response.status === 204) {
        return {} as T;
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (response.status === 405) {
          throw new Error('405 Method Not Allowed: The frontend is hitting a static route instead of the backend. Make sure VITE_API_URL is configured in your Vercel project settings.');
        }
        throw new Error(`API returned non-JSON response (${response.status} ${response.statusText}). Verify that VITE_API_URL points to your active Render backend.`);
      }

      if (!response.ok) {
        let errorMsg = `Request failed (${response.status})`;
        try {
          const errorData = await response.json();
          if (errorData.detail) {
            if (typeof errorData.detail === 'string') {
              errorMsg = errorData.detail;
            } else if (Array.isArray(errorData.detail) && errorData.detail[0]?.msg) {
              errorMsg = errorData.detail[0].msg;
            } else {
              errorMsg = JSON.stringify(errorData.detail);
            }
          }
        } catch {
          // ignore
        }
        throw new Error(errorMsg);
      }

      return response.json();
    };

    if (!dedupeKey) {
      return execute();
    }

    const promise = execute().finally(() => {
      this.pendingGets.delete(dedupeKey);
    });
    this.pendingGets.set(dedupeKey, promise);
    return promise;
  }

  // Auth
  async register(email: string, password: string, fullName?: string) {
    const res = await this.request<{ access_token: string; email: string; full_name?: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, full_name: fullName }),
    });
    this.setToken(res.access_token);
    return res;
  }

  async login(email: string, password: string) {
    const res = await this.request<{ access_token: string; email: string; full_name?: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    this.setToken(res.access_token);
    return res;
  }

  logout() {
    this.setToken(null);
  }

  async getMe(): Promise<User> {
    return this.request<User>('/users/me');
  }

  // Assets
  async getAssets(query?: string, market?: 'IN' | 'crypto' | 'all'): Promise<Asset[]> {
    const params = new URLSearchParams();
    if (query) params.set('query', query);
    if (market) params.set('market', market);
    const qs = params.toString();
    return this.request<Asset[]>(qs ? `/assets?${qs}` : '/assets');
  }

  async getAsset(assetId: number): Promise<Asset> {
    return this.request<Asset>(`/assets/${assetId}`);
  }

  async getAssetQuotes(assetId: number): Promise<Quote[]> {
    return this.request<Quote[]>(`/assets/${assetId}/quotes`);
  }

  async getAssetBars(assetId: number, interval = '1D', range?: string): Promise<Bar[]> {
    const params = new URLSearchParams({ interval });
    if (range) params.set('range', range);
    return this.request<Bar[]>(`/assets/${assetId}/bars?${params.toString()}`);
  }

  async getMarketStatus(): Promise<MarketStatus> {
    return this.request<MarketStatus>('/assets/market-status');
  }

  // Crypto Market Data (Binance -> Coinbase -> Kraken via market_data)
  async getCryptoTickers(): Promise<CryptoTicker[]> {
    return this.request<CryptoTicker[]>('/crypto/tickers');
  }

  async getCryptoTicker(symbol: string): Promise<CryptoTicker> {
    return this.request<CryptoTicker>(`/crypto/ticker?symbol=${encodeURIComponent(symbol)}`);
  }

  async getCryptoUniverseQuotes(): Promise<CryptoPairQuote[]> {
    return this.request<CryptoPairQuote[]>('/crypto/universe');
  }

  async getCryptoPairQuote(symbol: string): Promise<CryptoPairQuote> {
    return this.request<CryptoPairQuote>(`/crypto/quote?symbol=${encodeURIComponent(symbol)}`);
  }

  async getCryptoBars(symbol: string, interval = '1m', range = '1d'): Promise<Bar[]> {
    const params = new URLSearchParams({ symbol, interval, range });
    return this.request<Bar[]>(`/crypto/bars?${params.toString()}`);
  }

  async getCryptoMarketStatus(): Promise<MarketStatus> {
    return this.request<MarketStatus>('/crypto/market-status');
  }

  // Watchlist
  async getWatchlist(): Promise<{ id: number; asset_id: number; asset: Asset; created_at: string }[]> {
    return this.request('/watchlist');
  }

  async addToWatchlist(assetId: number) {
    return this.request('/watchlist', {
      method: 'POST',
      body: JSON.stringify({ asset_id: assetId }),
    });
  }

  async removeFromWatchlist(assetId: number) {
    return this.request(`/watchlist/${assetId}`, {
      method: 'DELETE',
    });
  }

  // Orders
  async submitOrder(data: {
    asset_id: number;
    side: OrderSide;
    order_type: OrderType;
    quantity: number;
    limit_price?: number;
    idempotency_key?: string;
  }): Promise<Order> {
    return this.request<Order>('/orders', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getOrders(statusFilter?: string): Promise<Order[]> {
    const url = statusFilter ? `/orders?status=${statusFilter}` : '/orders';
    return this.request<Order[]>(url);
  }

  async cancelOrder(orderId: number): Promise<Order> {
    return this.request<Order>(`/orders/${orderId}/cancel`, {
      method: 'POST',
    });
  }

  // Portfolio & History
  async getPortfolio(): Promise<PortfolioSummary> {
    return this.request<PortfolioSummary>('/portfolio');
  }

  async resetPortfolio(): Promise<PortfolioSummary> {
    return this.request<PortfolioSummary>('/portfolio/reset', {
      method: 'POST',
    });
  }

  async getLedger(): Promise<LedgerEntry[]> {
    return this.request<LedgerEntry[]>('/ledger');
  }

  async getExecutions(): Promise<Execution[]> {
    return this.request<Execution[]>('/executions');
  }

  // Journal
  async getJournal(assetId?: number): Promise<JournalEntry[]> {
    const url = assetId ? `/journal?asset_id=${assetId}` : '/journal';
    return this.request<JournalEntry[]>(url);
  }

  async createJournal(data: {
    thesis: string;
    asset_id?: number;
    order_id?: number;
    planned_entry?: number;
    planned_stop?: number;
    planned_target?: number;
    exit_reason?: string;
    lesson_learned?: string;
  }): Promise<JournalEntry> {
    return this.request<JournalEntry>('/journal', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateJournal(id: number, data: Partial<JournalEntry>): Promise<JournalEntry> {
    return this.request<JournalEntry>(`/journal/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteJournal(id: number): Promise<void> {
    return this.request<void>(`/journal/${id}`, {
      method: 'DELETE',
    });
  }

  // Analytics
  async getAnalytics(): Promise<AnalyticsSummary> {
    return this.request<AnalyticsSummary>('/analytics/summary');
  }

  // Global Markets
  async getMarketsOverview(): Promise<MarketOverview> {
    return this.request<MarketOverview>('/markets/overview');
  }

  async getIndices(params?: {
    market?: string;
    exchange?: string;
    category?: string;
    q?: string;
    sort_by?: string;
    sort_dir?: string;
  }): Promise<MarketInstrument[]> {
    const qs = new URLSearchParams();
    if (params?.market) qs.set('market', params.market);
    if (params?.exchange) qs.set('exchange', params.exchange);
    if (params?.category) qs.set('category', params.category);
    if (params?.q) qs.set('q', params.q);
    if (params?.sort_by) qs.set('sort_by', params.sort_by);
    if (params?.sort_dir) qs.set('sort_dir', params.sort_dir);
    const s = qs.toString();
    return this.request<MarketInstrument[]>(s ? `/markets/indices?${s}` : '/markets/indices');
  }

  async getIndexCategories(): Promise<IndexCategory[]> {
    return this.request<IndexCategory[]>('/markets/indices/categories');
  }

  async getIndexDetail(symbol: string): Promise<IndexDetail> {
    return this.request<IndexDetail>(`/markets/indices/${encodeURIComponent(symbol)}`);
  }

  async getIndexConstituents(symbol: string): Promise<ConstituentsResponse> {
    return this.request<ConstituentsResponse>(`/markets/indices/${encodeURIComponent(symbol)}/constituents`);
  }

  async getGlobalStocks(params?: {
    market?: string;
    exchange?: string;
    sector?: string;
    cap?: string;
    q?: string;
    page?: number;
    page_size?: number;
    sort_by?: string;
    sort_dir?: string;
  }): Promise<PaginatedStocks> {
    const qs = new URLSearchParams();
    if (params?.market) qs.set('market', params.market);
    if (params?.exchange) qs.set('exchange', params.exchange);
    if (params?.sector) qs.set('sector', params.sector);
    if (params?.cap) qs.set('cap', params.cap);
    if (params?.q) qs.set('q', params.q);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.page_size) qs.set('page_size', String(params.page_size));
    if (params?.sort_by) qs.set('sort_by', params.sort_by);
    if (params?.sort_dir) qs.set('sort_dir', params.sort_dir);
    const s = qs.toString();
    return this.request<PaginatedStocks>(s ? `/markets/stocks?${s}` : '/markets/stocks');
  }

  async getStockDetail(symbol: string, exchange?: string): Promise<StockDetail> {
    const qs = exchange ? `?exchange=${encodeURIComponent(exchange)}` : '';
    return this.request<StockDetail>(`/markets/stocks/${encodeURIComponent(symbol)}${qs}`);
  }

  async getInstrumentHistory(symbol: string, timeframe = '1M', exchange?: string): Promise<Bar[]> {
    const qs = new URLSearchParams({ timeframe });
    if (exchange) qs.set('exchange', exchange);
    return this.request<Bar[]>(`/markets/history/${encodeURIComponent(symbol)}?${qs.toString()}`);
  }

  async getMarketMovers(params?: {
    market?: string;
    exchange?: string;
    sector?: string;
    cap?: string;
    limit?: number;
  }): Promise<MarketMovers> {
    const qs = new URLSearchParams();
    if (params?.market) qs.set('market', params.market);
    if (params?.exchange) qs.set('exchange', params.exchange);
    if (params?.sector) qs.set('sector', params.sector);
    if (params?.cap) qs.set('cap', params.cap);
    if (params?.limit) qs.set('limit', String(params.limit));
    const s = qs.toString();
    return this.request<MarketMovers>(s ? `/markets/movers?${s}` : '/markets/movers');
  }

  async getSectorPerformance(market?: string): Promise<SectorPerformance[]> {
    const qs = market ? `?market=${encodeURIComponent(market)}` : '';
    return this.request<SectorPerformance[]>(`/markets/sectors${qs}`);
  }

  async globalMarketSearch(q: string): Promise<GlobalSearchResults> {
    return this.request<GlobalSearchResults>(`/markets/search?q=${encodeURIComponent(q)}`);
  }

  async getInstrumentWatchlist(): Promise<InstrumentWatchlistItem[]> {
    return this.request<InstrumentWatchlistItem[]>('/markets/watchlist');
  }

  async addInstrumentToWatchlist(instrumentId: number): Promise<InstrumentWatchlistItem> {
    return this.request<InstrumentWatchlistItem>('/markets/watchlist', {
      method: 'POST',
      body: JSON.stringify({ instrument_id: instrumentId }),
    });
  }

  async removeInstrumentFromWatchlist(instrumentId: number): Promise<void> {
    return this.request<void>(`/markets/watchlist/${instrumentId}`, {
      method: 'DELETE',
    });
  }

  getMarketsWebSocketUrl(): string {
    const base = API_BASE.startsWith('http')
      ? API_BASE.replace(/^http/, 'ws')
      : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}${API_BASE}`;
    return `${base}/markets/ws`;
  }
}

export const api = new ApiClient();

