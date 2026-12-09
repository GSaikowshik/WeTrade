import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { Asset, Bar, PortfolioSummary, StockDetail, User } from '../types';
import { fmtCurrencyValue, fmtIndexValue } from '../utils/format';
import { MarketsSubNav } from '../components/MarketsSubNav';
import { InstrumentStatusBadge } from '../components/InstrumentStatusBadge';
import { PriceChart } from '../components/PriceChart';
import { OrderTicket } from '../components/OrderTicket';

const TIMEFRAMES = ['1D', '1W', '1M', '3M', '6M', '1Y', '5Y', 'ALL'];

interface StockDetailPageProps {
  user: User | null;
  portfolio: PortfolioSummary | null;
  assets: Asset[];
  onRefreshPortfolio: () => void;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

export const StockDetailPage: React.FC<StockDetailPageProps> = ({
  user,
  portfolio,
  assets,
  onRefreshPortfolio,
  onOpenAuth,
}) => {
  const { symbol = '' } = useParams<{ symbol: string }>();
  const [searchParams] = useSearchParams();
  const exchangeParam = searchParams.get('exchange') || undefined;

  const [detail, setDetail] = useState<StockDetail | null>(null);
  const [bars, setBars] = useState<Bar[]>([]);
  const [timeframe, setTimeframe] = useState('1M');
  const [loading, setLoading] = useState(true);
  const [loadingBars, setLoadingBars] = useState(false);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [showOrderTicket, setShowOrderTicket] = useState(false);
  const [ticketSide, setTicketSide] = useState<'BUY' | 'SELL'>('BUY');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const d = await api.getStockDetail(symbol, exchangeParam);
        if (!active) return;
        setDetail(d);

        try {
          const prev = JSON.parse(localStorage.getItem('wetrade_recently_viewed') || '[]');
          const entry = {
            symbol: d.instrument.symbol,
            name: d.instrument.name,
            type: 'EQUITY',
            exchange: d.instrument.exchange,
          };
          const next = [entry, ...prev.filter((x: any) => x.symbol !== entry.symbol)].slice(0, 10);
          localStorage.setItem('wetrade_recently_viewed', JSON.stringify(next));
        } catch {
          // ignore
        }

        if (user || api.getToken()) {
          api.getInstrumentWatchlist()
            .then((wl) => {
              if (active) {
                setInWatchlist(wl.some((w) => w.instrument_id === d.instrument.instrument_id));
              }
            })
            .catch(() => {});
        }
      } catch (err) {
        console.error('Failed to load stock detail', err);
        if (active) setDetail(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [symbol, exchangeParam, user]);

  useEffect(() => {
    if (!symbol) return;
    let active = true;
    setLoadingBars(true);
    api
      .getInstrumentHistory(symbol, timeframe, exchangeParam)
      .then((b) => {
        if (active) setBars(b);
      })
      .catch(() => {
        if (active) setBars([]);
      })
      .finally(() => {
        if (active) setLoadingBars(false);
      });
    return () => {
      active = false;
    };
  }, [symbol, exchangeParam, timeframe]);

  const toggleWatchlist = async () => {
    if (!detail) return;
    if (!user && !api.getToken()) {
      onOpenAuth?.('login');
      return;
    }
    try {
      if (inWatchlist) {
        await api.removeInstrumentFromWatchlist(detail.instrument.instrument_id);
        setInWatchlist(false);
      } else {
        await api.addInstrumentToWatchlist(detail.instrument.instrument_id);
        setInWatchlist(true);
      }
    } catch (err) {
      console.error('Watchlist toggle failed', err);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <MarketsSubNav />
        <div className="h-40 rounded-3xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        <div className="h-80 rounded-3xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-6">
        <MarketsSubNav />
        <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200 dark:border-white/10 p-10 text-center space-y-3">
          <h1 className="text-xl font-black text-slate-900 dark:text-white">Stock not found</h1>
          <Link to="/markets/stocks" className="text-xs font-bold text-emerald-600 underline">
            Back to Stock Explorer
          </Link>
        </div>
      </div>
    );
  }

  const inst = detail.instrument;
  const hasVal = inst.last_value !== null && inst.last_value !== undefined;
  const pct = inst.percentage_change ?? 0;
  const abs = inst.absolute_change ?? 0;
  const isUp = pct >= 0;
  const tradableAsset = inst.asset_id ? assets.find((a) => a.id === inst.asset_id) : undefined;

  return (
    <div className="space-y-6 pb-16">
      <MarketsSubNav />

      {/* Header */}
      <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
              {inst.exchange} · {inst.symbol}
            </span>
            <InstrumentStatusBadge
              marketStatus={inst.market_status}
              dataType={inst.data_type}
              isStale={inst.is_stale}
              isSupported={inst.is_supported}
              hasValue={hasVal}
            />
            {inst.sector && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                {inst.sector}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {inst.name}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {inst.industry || inst.sector || 'Equity'} · {inst.country} · Currency: {inst.currency}
            {inst.timestamp ? ` · Updated ${new Date(inst.timestamp).toLocaleString()}` : ''}
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2.5">
          <div className="text-3xl font-black font-mono text-slate-900 dark:text-white">
            {hasVal ? fmtCurrencyValue(inst.last_value, inst.currency) : 'Unavailable'}
          </div>
          {hasVal && (
            <div className={`text-sm font-mono font-bold ${isUp ? 'text-emerald-600' : 'text-rose-600'}`}>
              {isUp ? '+' : ''}{fmtCurrencyValue(abs, inst.currency)} ({isUp ? '+' : ''}{pct.toFixed(2)}%)
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={toggleWatchlist}
              className={`px-4 py-2 rounded-full text-xs font-bold border transition-all ${
                inWatchlist
                  ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200'
              }`}
            >
              {inWatchlist ? '★ Watchlisted' : '☆ Watchlist'}
            </button>
            {tradableAsset ? (
              <>
                <button
                  type="button"
                  onClick={() => { setTicketSide('BUY'); setShowOrderTicket(true); }}
                  className="px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                >
                  Buy Virtually
                </button>
                <button
                  type="button"
                  onClick={() => { setTicketSide('SELL'); setShowOrderTicket(true); }}
                  className="px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
                >
                  Sell Virtually
                </button>
              </>
            ) : inst.is_tradable_virtual ? (
              <Link
                to={`/markets?symbol=${encodeURIComponent(inst.symbol)}`}
                className="px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
              >
                Open Virtual Terminal
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Open', val: inst.open ? fmtCurrencyValue(inst.open, inst.currency) : '—' },
          { label: 'Prev Close', val: inst.previous_close ? fmtCurrencyValue(inst.previous_close, inst.currency) : '—' },
          { label: 'Day High', val: inst.high ? fmtCurrencyValue(inst.high, inst.currency) : '—' },
          { label: 'Day Low', val: inst.low ? fmtCurrencyValue(inst.low, inst.currency) : '—' },
          { label: '52W High', val: inst.week_52_high ? fmtCurrencyValue(inst.week_52_high, inst.currency) : '—' },
          { label: 'Volume', val: inst.volume ? fmtIndexValue(inst.volume, 0) : '—' },
        ].map((stat) => (
          <div key={stat.label} className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{stat.label}</p>
            <p className="text-sm font-mono font-bold text-slate-900 dark:text-white mt-1">{stat.val}</p>
          </div>
        ))}
      </div>

      {/* Chart */}
      <div>
        {loadingBars ? (
          <div className="h-80 rounded-[28px] bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
        ) : (
          <PriceChart
            bars={bars}
            symbol={inst.symbol}
            currency={inst.currency}
            interval={timeframe}
            intervals={TIMEFRAMES}
            onIntervalChange={setTimeframe}
          />
        )}
      </div>

      {/* Company Info */}
      <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-6 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Exchange</p>
          <p className="font-bold text-slate-900 dark:text-white mt-1">{inst.exchange} ({inst.country})</p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Sector</p>
          <p className="font-bold text-slate-900 dark:text-white mt-1">{inst.sector || '—'}</p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Industry</p>
          <p className="font-bold text-slate-900 dark:text-white mt-1">{inst.industry || '—'}</p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Market Cap Tier</p>
          <p className="font-bold text-slate-900 dark:text-white mt-1 uppercase">{inst.market_cap_tier || '—'}</p>
        </div>
      </div>

      {/* Related Stocks */}
      {detail.related_stocks.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-black text-slate-900 dark:text-white">Related Stocks</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {detail.related_stocks.map((r) => (
              <Link
                key={`${r.exchange}-${r.symbol}`}
                to={`/markets/stocks/${encodeURIComponent(r.symbol)}?exchange=${encodeURIComponent(r.exchange)}`}
                className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-4 hover:border-emerald-400 transition-all flex items-center justify-between"
              >
                <div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">{r.symbol}</p>
                  <p className="text-[11px] text-slate-400 truncate max-w-[160px]">{r.name}</p>
                </div>
                <span className="text-xs font-mono font-bold text-slate-900 dark:text-white">
                  {r.last_value !== null && r.last_value !== undefined ? fmtCurrencyValue(r.last_value, r.currency) : '—'}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {showOrderTicket && tradableAsset && (
        <OrderTicket
          asset={tradableAsset}
          portfolio={portfolio}
          initialSide={ticketSide}
          onSuccess={onRefreshPortfolio}
          onClose={() => setShowOrderTicket(false)}
        />
      )}
    </div>
  );
};
