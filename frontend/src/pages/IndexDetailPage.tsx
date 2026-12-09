import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { Bar, ConstituentsResponse, IndexDetail, User } from '../types';
import { fmtIndexValue } from '../utils/format';
import { MarketsSubNav } from '../components/MarketsSubNav';
import { InstrumentStatusBadge } from '../components/InstrumentStatusBadge';
import { PriceChart } from '../components/PriceChart';

const TIMEFRAMES = ['1D', '1W', '1M', '3M', '6M', '1Y', '5Y', 'ALL'];

interface IndexDetailPageProps {
  user: User | null;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

export const IndexDetailPage: React.FC<IndexDetailPageProps> = ({ user, onOpenAuth }) => {
  const { symbol = '' } = useParams<{ symbol: string }>();
  const [detail, setDetail] = useState<IndexDetail | null>(null);
  const [constituents, setConstituents] = useState<ConstituentsResponse | null>(null);
  const [bars, setBars] = useState<Bar[]>([]);
  const [timeframe, setTimeframe] = useState('1M');
  const [loading, setLoading] = useState(true);
  const [loadingBars, setLoadingBars] = useState(false);
  const [inWatchlist, setInWatchlist] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [d, c] = await Promise.all([
          api.getIndexDetail(symbol),
          api.getIndexConstituents(symbol).catch(() => null),
        ]);
        if (!active) return;
        setDetail(d);
        setConstituents(c);

        try {
          const prev = JSON.parse(localStorage.getItem('wetrade_recently_viewed') || '[]');
          const entry = {
            symbol: d.instrument.symbol,
            name: d.instrument.name,
            type: 'INDEX',
            exchange: d.instrument.exchange,
          };
          const next = [entry, ...prev.filter((x: any) => x.symbol !== entry.symbol)].slice(0, 10);
          localStorage.setItem('wetrade_recently_viewed', JSON.stringify(next));
        } catch {
          // ignore storage errors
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
        console.error('Failed to load index detail', err);
        if (active) setDetail(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [symbol, user]);

  useEffect(() => {
    if (!symbol) return;
    let active = true;
    setLoadingBars(true);
    api
      .getInstrumentHistory(symbol, timeframe)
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
  }, [symbol, timeframe]);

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
          <h1 className="text-xl font-black text-slate-900 dark:text-white">Index not found</h1>
          <Link to="/markets/indices" className="text-xs font-bold text-emerald-600 underline">
            Back to Index Explorer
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

  return (
    <div className="space-y-6 pb-16">
      <MarketsSubNav />

      {/* Header */}
      <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
              {inst.exchange} · {inst.category || 'Index'}
            </span>
            <InstrumentStatusBadge
              marketStatus={inst.market_status}
              dataType={inst.data_type}
              isStale={inst.is_stale}
              isSupported={inst.is_supported}
              hasValue={hasVal}
            />
            {inst.data_source && (
              <span className="text-[10px] font-mono text-slate-400">Source: {inst.data_source}</span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {inst.name}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {inst.symbol} · {inst.country} · Currency: {inst.currency}
            {inst.timestamp ? ` · Updated ${new Date(inst.timestamp).toLocaleString()}` : ''}
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2">
          <div className="text-3xl font-black font-mono text-slate-900 dark:text-white">
            {hasVal ? fmtIndexValue(inst.last_value, 2) : 'Unavailable'}
          </div>
          {hasVal && (
            <div className={`text-sm font-mono font-bold ${isUp ? 'text-emerald-600' : 'text-rose-600'}`}>
              {isUp ? '+' : ''}{fmtIndexValue(abs, 2)} ({isUp ? '+' : ''}{pct.toFixed(2)}%)
            </div>
          )}
          <button
            type="button"
            onClick={toggleWatchlist}
            className={`px-4 py-2 rounded-full text-xs font-bold border transition-all ${
              inWatchlist
                ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
            }`}
          >
            {inWatchlist ? '★ In Watchlist' : '☆ Add to Watchlist'}
          </button>
        </div>
      </div>

      {/* Market Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Open', val: inst.open },
          { label: 'Prev Close', val: inst.previous_close },
          { label: 'Day High', val: inst.high },
          { label: 'Day Low', val: inst.low },
          { label: '52W High', val: inst.week_52_high },
          { label: '52W Low', val: inst.week_52_low },
        ].map((stat) => (
          <div key={stat.label} className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{stat.label}</p>
            <p className="text-sm font-mono font-bold text-slate-900 dark:text-white mt-1">
              {stat.val !== null && stat.val !== undefined ? fmtIndexValue(stat.val, 2) : '—'}
            </p>
          </div>
        ))}
      </div>

      {/* Historical Chart */}
      <div className="space-y-2">
        {loadingBars ? (
          <div className="h-80 rounded-[28px] bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
        ) : (
          <PriceChart
            bars={bars}
            symbol={inst.name}
            currency={inst.currency}
            interval={timeframe}
            intervals={TIMEFRAMES}
            onIntervalChange={setTimeframe}
          />
        )}
      </div>

      {/* Constituents */}
      <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-white/10 p-6 space-y-3">
        <h2 className="text-base font-black text-slate-900 dark:text-white">Index Constituents</h2>
        {constituents && constituents.available && constituents.items.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/10 text-[10px] uppercase text-slate-400">
                  <th className="py-2">Company</th>
                  <th className="py-2 text-right">Weight %</th>
                  <th className="py-2 text-right">Price</th>
                  <th className="py-2 text-right">Change %</th>
                </tr>
              </thead>
              <tbody>
                {constituents.items.map((item) => (
                  <tr key={item.symbol} className="border-b border-slate-50 dark:border-white/5">
                    <td className="py-2 font-bold">{item.name} ({item.symbol})</td>
                    <td className="py-2 text-right font-mono">{item.weight ?? '—'}</td>
                    <td className="py-2 text-right font-mono">{item.last_value ?? '—'}</td>
                    <td className="py-2 text-right font-mono">{item.percentage_change ?? '—'}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/10 p-4 text-xs text-slate-600 dark:text-slate-300">
            {constituents?.reason ||
              'Constituent weights are unavailable from the current market data provider.'}
          </div>
        )}
      </div>

      {/* Related Indices */}
      {detail.related_indices.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-black text-slate-900 dark:text-white">Related Indices</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {detail.related_indices.map((r) => (
              <Link
                key={r.instrument_id}
                to={`/markets/indices/${encodeURIComponent(r.symbol)}`}
                className="bg-white dark:bg-dark-surface rounded-2xl border border-slate-200/80 dark:border-white/10 p-4 hover:border-emerald-400 transition-all flex items-center justify-between"
              >
                <div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">{r.name}</p>
                  <p className="text-[10px] text-slate-400">{r.exchange}</p>
                </div>
                <span className="text-xs font-mono font-bold text-slate-900 dark:text-white">
                  {r.last_value !== null && r.last_value !== undefined ? fmtIndexValue(r.last_value, 2) : '—'}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
