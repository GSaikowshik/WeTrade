import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import {
  IndexCategory,
  MarketInstrument,
  MarketMovers,
  MarketOverview,
  PaginatedStocks,
  SectorPerformance,
} from '../types';
import { fmtCurrencyValue, fmtIndexValue } from '../utils/format';
import { MarketsSubNav } from '../components/MarketsSubNav';
import { InstrumentStatusBadge } from '../components/InstrumentStatusBadge';

export type ExplorerSection =
  | 'overview'
  | 'india'
  | 'us'
  | 'global'
  | 'indices'
  | 'stocks'
  | 'sectors'
  | 'movers';

interface MarketsExplorerPageProps {
  section: ExplorerSection;
}

const IndexCard: React.FC<{ idx: MarketInstrument }> = ({ idx }) => {
  const hasVal = idx.last_value !== null && idx.last_value !== undefined;
  const pct = idx.percentage_change ?? 0;
  const abs = idx.absolute_change ?? 0;
  const isUp = pct > 0;
  const isDown = pct < 0;
  const deltaCls = !hasVal
    ? 'text-slate-400'
    : isUp
      ? 'text-emerald-600 dark:text-emerald-400'
      : isDown
        ? 'text-rose-600 dark:text-rose-400'
        : 'text-slate-500';

  return (
    <Link
      to={`/markets/indices/${encodeURIComponent(idx.symbol)}`}
      className="group bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-4 hover:border-emerald-300 dark:hover:border-emerald-500/40 hover:shadow-md transition-all flex flex-col justify-between gap-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
            {idx.name}
          </p>
          <p className="text-[10px] font-medium text-slate-400 mt-0.5">
            {idx.exchange} · {idx.country}
          </p>
        </div>
        <InstrumentStatusBadge
          marketStatus={idx.market_status}
          dataType={idx.data_type}
          isStale={idx.is_stale}
          isSupported={idx.is_supported}
          hasValue={hasVal}
        />
      </div>
      <div className="flex items-baseline justify-between gap-2 pt-1">
        <span className="text-base font-black font-mono text-slate-900 dark:text-white">
          {hasVal ? fmtIndexValue(idx.last_value, 2) : '—'}
        </span>
        {hasVal ? (
          <span className={`text-xs font-mono font-bold ${deltaCls}`}>
            {isUp ? '+' : ''}{fmtIndexValue(abs, 2)} ({isUp ? '+' : ''}{pct.toFixed(2)}%)
          </span>
        ) : (
          <span className="text-[11px] text-slate-400">Unavailable</span>
        )}
      </div>
    </Link>
  );
};

const StockTable: React.FC<{ items: MarketInstrument[]; emptyMessage?: string }> = ({
  items,
  emptyMessage = 'No stocks match the selected filters.',
}) => {
  if (!items.length) {
    return (
      <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
        {emptyMessage}
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-100 dark:border-white/10 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <th className="py-3 px-4">Company</th>
            <th className="py-3 px-3">Exchange</th>
            <th className="py-3 px-3">Sector</th>
            <th className="py-3 px-3 text-right">Price</th>
            <th className="py-3 px-3 text-right">Change</th>
            <th className="py-3 px-3">Status</th>
            <th className="py-3 px-4 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
          {items.map((s) => {
            const hasVal = s.last_value !== null && s.last_value !== undefined;
            const pct = s.percentage_change ?? 0;
            const isUp = pct > 0;
            const isDown = pct < 0;
            const deltaCls = !hasVal
              ? 'text-slate-400'
              : isUp
                ? 'text-emerald-600 dark:text-emerald-400'
                : isDown
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500';

            return (
              <tr key={`${s.exchange}-${s.symbol}`} className="hover:bg-slate-50/80 dark:hover:bg-white/5">
                <td className="py-3 px-4">
                  <Link
                    to={`/markets/stocks/${encodeURIComponent(s.symbol)}?exchange=${encodeURIComponent(s.exchange)}`}
                    className="font-bold text-slate-900 dark:text-white hover:text-emerald-600 dark:hover:text-emerald-400"
                  >
                    {s.name}
                  </Link>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[11px] font-mono text-slate-500">{s.symbol}</span>
                    {s.market_cap_tier && (
                      <span className="rounded px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 text-[9px] font-bold uppercase text-slate-500">
                        {s.market_cap_tier}
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 px-3 font-semibold text-slate-600 dark:text-slate-300">{s.exchange}</td>
                <td className="py-3 px-3 text-slate-500 dark:text-slate-400">{s.sector || '—'}</td>
                <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                  {hasVal ? fmtCurrencyValue(s.last_value, s.currency) : '—'}
                </td>
                <td className={`py-3 px-3 text-right font-mono font-bold ${deltaCls}`}>
                  {hasVal ? `${isUp ? '+' : ''}${pct.toFixed(2)}%` : '—'}
                </td>
                <td className="py-3 px-3">
                  <InstrumentStatusBadge
                    marketStatus={s.market_status}
                    dataType={s.data_type}
                    isStale={s.is_stale}
                    isSupported={s.is_supported}
                    hasValue={hasVal}
                  />
                </td>
                <td className="py-3 px-4 text-right">
                  {s.is_tradable_virtual ? (
                    <Link
                      to={`/markets?symbol=${encodeURIComponent(s.symbol)}`}
                      className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-100"
                    >
                      Trade Sim
                    </Link>
                  ) : (
                    <Link
                      to={`/markets/stocks/${encodeURIComponent(s.symbol)}?exchange=${encodeURIComponent(s.exchange)}`}
                      className="text-[11px] font-bold text-slate-500 hover:text-emerald-600"
                    >
                      Details →
                    </Link>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export const MarketsExplorerPage: React.FC<MarketsExplorerPageProps> = ({ section }) => {
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [indices, setIndices] = useState<MarketInstrument[]>([]);
  const [categories, setCategories] = useState<IndexCategory[]>([]);
  const [stocksPage, setStocksPage] = useState<PaginatedStocks | null>(null);
  const [movers, setMovers] = useState<MarketMovers | null>(null);
  const [sectors, setSectors] = useState<SectorPerformance[]>([]);

  // Filter states
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [marketFilter, setMarketFilter] = useState<string>(
    section === 'india' ? 'IN' : section === 'us' ? 'US' : 'all'
  );
  const [exchangeFilter, setExchangeFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sectorFilter, setSectorFilter] = useState<string>('all');
  const [capFilter, setCapFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const [recentlyViewed] = useState<Array<{ symbol: string; name: string; type: string; exchange: string }>>(() => {
    try {
      return JSON.parse(localStorage.getItem('wetrade_recently_viewed') || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    setMarketFilter(section === 'india' ? 'IN' : section === 'us' ? 'US' : 'all');
    setExchangeFilter('all');
    setCategoryFilter('all');
    setSectorFilter('all');
    setCapFilter('all');
    setPage(1);
    setSortBy(section === 'stocks' ? 'symbol' : 'name');
    setSortDir('asc');
  }, [section]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        if (section === 'overview') {
          const data = await api.getMarketsOverview();
          if (active) setOverview(data);
        } else if (section === 'india' || section === 'us') {
          const mkt = section === 'india' ? 'IN' : 'US';
          const [idxList, stkRes, movRes, secRes] = await Promise.all([
            api.getIndices({ market: mkt }),
            api.getGlobalStocks({
              market: mkt,
              exchange: exchangeFilter !== 'all' ? exchangeFilter : undefined,
              sector: sectorFilter !== 'all' ? sectorFilter : undefined,
              cap: capFilter !== 'all' ? capFilter : undefined,
              q: query.trim() || undefined,
              page,
              page_size: 20,
            }),
            api.getMarketMovers({ market: mkt, limit: 5 }),
            api.getSectorPerformance(mkt),
          ]);
          if (active) {
            setIndices(idxList);
            setStocksPage(stkRes);
            setMovers(movRes);
            setSectors(secRes);
          }
        } else if (section === 'global') {
          const idxList = await api.getIndices({ market: 'GLOBAL' });
          if (active) setIndices(idxList);
        } else if (section === 'indices') {
          const [idxList, catList] = await Promise.all([
            api.getIndices({
              market: marketFilter !== 'all' ? marketFilter : undefined,
              exchange: exchangeFilter !== 'all' ? exchangeFilter : undefined,
              category: categoryFilter !== 'all' ? categoryFilter : undefined,
              q: query.trim() || undefined,
              sort_by: sortBy,
              sort_dir: sortDir,
            }),
            api.getIndexCategories(),
          ]);
          if (active) {
            setIndices(idxList);
            setCategories(catList);
          }
        } else if (section === 'stocks') {
          const stkRes = await api.getGlobalStocks({
            market: marketFilter !== 'all' ? marketFilter : undefined,
            exchange: exchangeFilter !== 'all' ? exchangeFilter : undefined,
            sector: sectorFilter !== 'all' ? sectorFilter : undefined,
            cap: capFilter !== 'all' ? capFilter : undefined,
            q: query.trim() || undefined,
            page,
            page_size: 25,
            sort_by: sortBy === 'name' ? 'name' : sortBy,
            sort_dir: sortDir,
          });
          if (active) setStocksPage(stkRes);
        } else if (section === 'sectors') {
          const secRes = await api.getSectorPerformance(marketFilter !== 'all' ? marketFilter : undefined);
          if (active) setSectors(secRes);
        } else if (section === 'movers') {
          const movRes = await api.getMarketMovers({
            market: marketFilter !== 'all' ? marketFilter : undefined,
            exchange: exchangeFilter !== 'all' ? exchangeFilter : undefined,
            sector: sectorFilter !== 'all' ? sectorFilter : undefined,
            cap: capFilter !== 'all' ? capFilter : undefined,
            limit: 10,
          });
          if (active) setMovers(movRes);
        }
      } catch (err) {
        console.error('Failed to load market explorer section', section, err);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [section, marketFilter, exchangeFilter, categoryFilter, sectorFilter, capFilter, query, sortBy, sortDir, page]);

  return (
    <div className="space-y-6 pb-16">
      <MarketsSubNav />

      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
      )}

      {!loading && section === 'overview' && overview && (
        <div className="space-y-8">
          {/* Market Status Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {Object.values(overview.market_statuses).map((st) => (
              <div
                key={st.exchange}
                className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">{st.exchange}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      st.is_open
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {st.session === '24_7' ? '24/7' : st.session.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">{st.message}</p>
              </div>
            ))}
          </div>

          {/* Indian Indices */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">Indian Market Indices</h2>
              <Link to="/markets/india" className="text-xs font-bold text-emerald-600 hover:underline">
                Explore Indian Markets →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {overview.indian_indices.slice(0, 8).map((idx) => (
                <IndexCard key={idx.instrument_id} idx={idx} />
              ))}
            </div>
          </section>

          {/* US Indices */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">US Market Indices</h2>
              <Link to="/markets/us" className="text-xs font-bold text-emerald-600 hover:underline">
                Explore US Markets →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {overview.us_indices.slice(0, 6).map((idx) => (
                <IndexCard key={idx.instrument_id} idx={idx} />
              ))}
            </div>
          </section>

          {/* Global Indices */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">Global Indices</h2>
              <Link to="/markets/global" className="text-xs font-bold text-emerald-600 hover:underline">
                All Global Markets →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {overview.global_indices.slice(0, 5).map((idx) => (
                <IndexCard key={idx.instrument_id} idx={idx} />
              ))}
            </div>
          </section>

          {/* Gainers & Losers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Top Gainers</h3>
                <Link to="/markets/movers" className="text-xs font-bold text-emerald-600">View all</Link>
              </div>
              <StockTable items={overview.top_gainers} emptyMessage="No live gainers available right now." />
            </div>
            <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Top Losers</h3>
                <Link to="/markets/movers" className="text-xs font-bold text-emerald-600">View all</Link>
              </div>
              <StockTable items={overview.top_losers} emptyMessage="No live losers available right now." />
            </div>
          </div>

          {/* Popular & Recently Viewed */}
          <section className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Popular Stocks</h3>
              <Link to="/markets/stocks" className="text-xs font-bold text-emerald-600">Explore Stock Catalogue →</Link>
            </div>
            <StockTable items={overview.popular_stocks} />
          </section>

          {recentlyViewed.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Recently Viewed</h3>
              <div className="flex flex-wrap gap-2">
                {recentlyViewed.slice(0, 8).map((rv) => (
                  <Link
                    key={`${rv.type}-${rv.symbol}`}
                    to={
                      rv.type === 'INDEX'
                        ? `/markets/indices/${encodeURIComponent(rv.symbol)}`
                        : `/markets/stocks/${encodeURIComponent(rv.symbol)}?exchange=${encodeURIComponent(rv.exchange)}`
                    }
                    className="px-3.5 py-2 rounded-full bg-white dark:bg-dark-surface border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-400"
                  >
                    {rv.symbol} · {rv.exchange}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {!loading && (section === 'india' || section === 'us') && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                {section === 'india' ? 'Indian Stock Market (NSE & BSE)' : 'US Stock Market (NASDAQ & NYSE)'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {section === 'india'
                  ? 'NIFTY & SENSEX indices, sectoral benchmarks, and NSE/BSE stock discovery'
                  : 'Major US indices, NASDAQ & NYSE stocks in USD, and US trading session status'}
              </p>
            </div>
            {movers && (
              <div className="flex items-center gap-3 bg-white dark:bg-dark-surface px-4 py-2 rounded-2xl border border-slate-200 dark:border-white/10 text-xs">
                <span className="font-bold text-emerald-600">Adv: {movers.breadth.advancing}</span>
                <span className="font-bold text-rose-600">Dec: {movers.breadth.declining}</span>
                <span className="text-slate-400">Unch: {movers.breadth.unchanged}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {indices.slice(0, 12).map((idx) => (
              <IndexCard key={idx.instrument_id} idx={idx} />
            ))}
          </div>

          {/* Sector pills */}
          {sectors.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {sectors.slice(0, 10).map((sec) => {
                const pct = sec.percentage_change;
                const isUp = (pct ?? 0) >= 0;
                return (
                  <button
                    key={`${sec.market}-${sec.sector}`}
                    type="button"
                    onClick={() => setSectorFilter(sectorFilter === sec.sector ? 'all' : sec.sector)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                      sectorFilter === sec.sector
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-dark-surface border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {sec.sector}{' '}
                    {pct !== null && pct !== undefined && (
                      <span className={sectorFilter === sec.sector ? 'text-white' : isUp ? 'text-emerald-600' : 'text-rose-600'}>
                        {isUp ? '+' : ''}{pct.toFixed(2)}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Stock Discovery Filters */}
          <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                placeholder="Search by symbol or company..."
                className="px-4 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs flex-1 min-w-[200px]"
              />
              <select
                value={exchangeFilter}
                onChange={(e) => { setExchangeFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="all">All Exchanges</option>
                {(stocksPage?.available_exchanges || []).map((ex) => (
                  <option key={ex} value={ex}>{ex}</option>
                ))}
              </select>
              <select
                value={capFilter}
                onChange={(e) => { setCapFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="all">All Market Caps</option>
                <option value="largecap">Largecap</option>
                <option value="midcap">Midcap</option>
                <option value="smallcap">Smallcap</option>
              </select>
            </div>
            <StockTable items={stocksPage?.items || []} />
          </div>
        </div>
      )}

      {!loading && section === 'global' && (
        <div className="space-y-8">
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Global Market Indices</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Major European and Asia-Pacific benchmark indices in local currencies
            </p>
          </div>
          {['Europe', 'Asia'].map((region) => {
            const regionItems = indices.filter((i) => i.region === region);
            if (!regionItems.length) return null;
            return (
              <section key={region} className="space-y-3">
                <h2 className="text-base font-black text-slate-900 dark:text-white">{region}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {regionItems.map((idx) => (
                    <IndexCard key={idx.instrument_id} idx={idx} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {!loading && section === 'indices' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Index Explorer</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Search and filter broad market, sectoral, thematic, volatility, and global indices
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold ${
                categoryFilter === 'all'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-dark-surface border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              All Categories
            </button>
            {categories.map((c) => (
              <button
                key={c.category}
                type="button"
                onClick={() => setCategoryFilter(c.category)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold ${
                  categoryFilter === c.category
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-dark-surface border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                {c.category} ({c.count})
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search index name or symbol..."
                className="px-4 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs flex-1 min-w-[200px]"
              />
              <select
                value={marketFilter}
                onChange={(e) => setMarketFilter(e.target.value)}
                className="px-3 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="all">All Markets</option>
                <option value="IN">India</option>
                <option value="US">United States</option>
                <option value="GLOBAL">Global</option>
              </select>
              <select
                value={`${sortBy}:${sortDir}`}
                onChange={(e) => {
                  const [sb, sd] = e.target.value.split(':');
                  setSortBy(sb);
                  setSortDir(sd as 'asc' | 'desc');
                }}
                className="px-3 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="name:asc">Name (A-Z)</option>
                <option value="percentage_change:desc">Top Gainers (%)</option>
                <option value="percentage_change:asc">Top Losers (%)</option>
                <option value="absolute_change:desc">Highest Abs Change</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/10 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Index</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Exchange</th>
                    <th className="py-3 px-3 text-right">Value</th>
                    <th className="py-3 px-3 text-right">Change</th>
                    <th className="py-3 px-3 text-right">Change %</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
                  {indices.map((idx) => {
                    const hasVal = idx.last_value !== null && idx.last_value !== undefined;
                    const pct = idx.percentage_change ?? 0;
                    const abs = idx.absolute_change ?? 0;
                    const isUp = pct > 0;
                    const isDown = pct < 0;
                    const deltaCls = !hasVal ? 'text-slate-400' : isUp ? 'text-emerald-600' : isDown ? 'text-rose-600' : 'text-slate-500';
                    return (
                      <tr key={idx.instrument_id} className="hover:bg-slate-50/80 dark:hover:bg-white/5">
                        <td className="py-3 px-4">
                          <Link
                            to={`/markets/indices/${encodeURIComponent(idx.symbol)}`}
                            className="font-bold text-slate-900 dark:text-white hover:text-emerald-600"
                          >
                            {idx.name}
                          </Link>
                          <p className="text-[11px] font-mono text-slate-400">{idx.symbol}</p>
                        </td>
                        <td className="py-3 px-3 text-slate-500">{idx.category || '—'}</td>
                        <td className="py-3 px-3 font-semibold text-slate-600 dark:text-slate-300">{idx.exchange}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {hasVal ? fmtIndexValue(idx.last_value, 2) : '—'}
                        </td>
                        <td className={`py-3 px-3 text-right font-mono font-semibold ${deltaCls}`}>
                          {hasVal ? `${isUp ? '+' : ''}${fmtIndexValue(abs, 2)}` : '—'}
                        </td>
                        <td className={`py-3 px-3 text-right font-mono font-bold ${deltaCls}`}>
                          {hasVal ? `${isUp ? '+' : ''}${pct.toFixed(2)}%` : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <InstrumentStatusBadge
                            marketStatus={idx.market_status}
                            dataType={idx.data_type}
                            isStale={idx.is_stale}
                            isSupported={idx.is_supported}
                            hasValue={hasVal}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {!loading && section === 'stocks' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Stock Explorer</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Browse Indian (NSE/BSE) and US (NASDAQ/NYSE) equities by sector and market capitalisation
            </p>
          </div>
          <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                placeholder="Search company or ticker..."
                className="px-4 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs flex-1 min-w-[200px]"
              />
              <select
                value={marketFilter}
                onChange={(e) => { setMarketFilter(e.target.value); setExchangeFilter('all'); setSectorFilter('all'); setPage(1); }}
                className="px-3 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="all">India + US</option>
                <option value="IN">India</option>
                <option value="US">United States</option>
              </select>
              <select
                value={sectorFilter}
                onChange={(e) => { setSectorFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="all">All Sectors</option>
                {(stocksPage?.available_sectors || []).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select
                value={capFilter}
                onChange={(e) => { setCapFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="all">All Caps</option>
                <option value="largecap">Largecap</option>
                <option value="midcap">Midcap</option>
                <option value="smallcap">Smallcap</option>
              </select>
            </div>

            <StockTable items={stocksPage?.items || []} />

            {stocksPage && stocksPage.total_pages > 1 && (
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-white/10 text-xs">
                <span className="text-slate-500">
                  Page {stocksPage.page} of {stocksPage.total_pages} ({stocksPage.total} stocks)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-full border border-slate-200 dark:border-white/10 disabled:opacity-40 font-semibold"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= stocksPage.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-full border border-slate-200 dark:border-white/10 disabled:opacity-40 font-semibold"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {!loading && section === 'sectors' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Sector Performance</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Compare Indian and US sector indices and constituent stock averages
              </p>
            </div>
            <select
              value={marketFilter}
              onChange={(e) => setMarketFilter(e.target.value)}
              className="px-3.5 py-2 rounded-full bg-white dark:bg-dark-surface border border-slate-200 dark:border-white/10 text-xs font-bold"
            >
              <option value="all">All Markets</option>
              <option value="IN">India</option>
              <option value="US">United States</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sectors.map((sec) => {
              const hasVal = sec.percentage_change !== null && sec.percentage_change !== undefined;
              const pct = sec.percentage_change ?? 0;
              const isUp = pct >= 0;
              return (
                <div
                  key={`${sec.market}-${sec.sector}`}
                  className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black text-slate-900 dark:text-white">{sec.sector}</p>
                      <p className="text-[11px] text-slate-400">
                        {sec.market === 'IN' ? 'India' : 'United States'} · {sec.stock_count} tracked stocks
                      </p>
                    </div>
                    {sec.index_symbol && (
                      <Link
                        to={`/markets/indices/${encodeURIComponent(sec.index_symbol)}`}
                        className="text-[11px] font-bold text-emerald-600 hover:underline"
                      >
                        {sec.index_symbol}
                      </Link>
                    )}
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-base font-mono font-bold text-slate-900 dark:text-white">
                      {sec.last_value !== null && sec.last_value !== undefined ? fmtCurrencyValue(sec.last_value, sec.currency) : 'Sector Avg'}
                    </span>
                    <span className={`text-sm font-mono font-black ${hasVal ? (isUp ? 'text-emerald-600' : 'text-rose-600') : 'text-slate-400'}`}>
                      {hasVal ? `${isUp ? '+' : ''}${pct.toFixed(2)}%` : 'Unavailable'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!loading && section === 'movers' && movers && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Market Movers</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Top gainers, top losers, most active by volume, and advancing/declining breadth
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={marketFilter}
                onChange={(e) => { setMarketFilter(e.target.value); setExchangeFilter('all'); }}
                className="px-3 py-2 rounded-full bg-white dark:bg-dark-surface border border-slate-200 dark:border-white/10 text-xs font-bold"
              >
                <option value="all">India + US</option>
                <option value="IN">India</option>
                <option value="US">United States</option>
              </select>
              <select
                value={exchangeFilter}
                onChange={(e) => setExchangeFilter(e.target.value)}
                className="px-3 py-2 rounded-full bg-white dark:bg-dark-surface border border-slate-200 dark:border-white/10 text-xs font-bold"
              >
                <option value="all">All Exchanges</option>
                <option value="NSE">NSE</option>
                <option value="BSE">BSE</option>
                <option value="NASDAQ">NASDAQ</option>
                <option value="NYSE">NYSE</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-4">
              <p className="text-[11px] font-bold text-slate-400 uppercase">Advancing</p>
              <p className="text-xl font-black font-mono text-emerald-600 mt-1">{movers.breadth.advancing}</p>
            </div>
            <div className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-4">
              <p className="text-[11px] font-bold text-slate-400 uppercase">Declining</p>
              <p className="text-xl font-black font-mono text-rose-600 mt-1">{movers.breadth.declining}</p>
            </div>
            <div className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-4">
              <p className="text-[11px] font-bold text-slate-400 uppercase">Unchanged</p>
              <p className="text-xl font-black font-mono text-slate-600 dark:text-slate-300 mt-1">{movers.breadth.unchanged}</p>
            </div>
            <div className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-4">
              <p className="text-[11px] font-bold text-slate-400 uppercase">Evaluated</p>
              <p className="text-xl font-black font-mono text-slate-900 dark:text-white mt-1">{movers.breadth.total_evaluated}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-5">
              <h2 className="text-sm font-black text-slate-900 dark:text-white mb-3">Top Gainers</h2>
              <StockTable items={movers.gainers} emptyMessage="No valid gainers data available." />
            </div>
            <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-5">
              <h2 className="text-sm font-black text-slate-900 dark:text-white mb-3">Top Losers</h2>
              <StockTable items={movers.losers} emptyMessage="No valid losers data available." />
            </div>
          </div>

          <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-5">
            <h2 className="text-sm font-black text-slate-900 dark:text-white mb-3">Most Active</h2>
            <StockTable items={movers.most_active} emptyMessage="No volume/activity data available." />
          </div>
        </div>
      )}
    </div>
  );
};
