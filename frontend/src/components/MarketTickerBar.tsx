import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MarketInstrument } from '../types';
import { api } from '../api/client';
import { fmtIndexValue } from '../utils/format';

function getStatusBadge(inst: MarketInstrument): { label: string; cls: string } {
  if (!inst.is_supported || inst.last_value === null || inst.last_value === undefined) {
    return {
      label: 'UNAVAILABLE',
      cls: 'bg-slate-200/80 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300',
    };
  }
  if (inst.is_stale) {
    return {
      label: 'STALE',
      cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
    };
  }
  if (inst.data_type === 'realtime' && inst.market_status === 'open') {
    return {
      label: 'LIVE',
      cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
    };
  }
  if (inst.market_status === 'open') {
    return {
      label: 'DELAYED',
      cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
    };
  }
  if (inst.market_status === 'pre_market') {
    return {
      label: 'PRE-MKT',
      cls: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300',
    };
  }
  if (inst.market_status === 'post_market') {
    return {
      label: 'POST-MKT',
      cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300',
    };
  }
  return {
    label: 'CLOSED',
    cls: 'bg-slate-200/80 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300',
  };
}

export const MarketTickerBar: React.FC = () => {
  const [items, setItems] = useState<MarketInstrument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const overview = await api.getMarketsOverview();
        if (active) {
          setItems(overview.ticker_indices || []);
          setError(false);
        }
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    const timer = setInterval(load, 45000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (loading) {
    return (
      <div
        className="w-full border-y border-slate-200/80 dark:border-white/10 bg-white/75 dark:bg-[#111927]/85 backdrop-blur-sm py-2 px-4"
        aria-label="Loading market ticker"
      >
        <div className="mx-auto max-w-7xl flex items-center gap-6 overflow-hidden">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-5 w-44 rounded bg-slate-200/70 dark:bg-slate-700/50 animate-pulse shrink-0" />
          ))}
        </div>
      </div>
    );
  }

  if (error || items.length === 0) {
    return (
      <div className="w-full border-y border-slate-200/80 dark:border-white/10 bg-white/75 dark:bg-[#111927]/85 py-2 px-4 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
        Live index ticker temporarily unavailable —{' '}
        <Link to="/markets/indices" className="font-semibold text-[#06825F] dark:text-emerald-400 underline">
          Explore Markets
        </Link>
      </div>
    );
  }

  const renderTrack = (prefix: string) =>
    items.map((idx) => {
      const hasValue = idx.last_value !== null && idx.last_value !== undefined;
      const absChg = idx.absolute_change ?? 0;
      const pctChg = idx.percentage_change ?? 0;
      const isUp = pctChg > 0;
      const isDown = pctChg < 0;
      const deltaCls = !hasValue
        ? 'text-slate-400'
        : isUp
          ? 'text-[#06825F] dark:text-emerald-400'
          : isDown
            ? 'text-[#D95353] dark:text-rose-400'
            : 'text-slate-500 dark:text-slate-400';
      const badge = getStatusBadge(idx);

      return (
        <Link
          key={`${prefix}-${idx.symbol}`}
          to={`/markets/indices/${encodeURIComponent(idx.symbol)}`}
          className="inline-flex items-center gap-2.5 px-4 py-1.5 border-r border-slate-200/70 dark:border-white/10 hover:bg-slate-100/70 dark:hover:bg-white/5 transition-colors shrink-0"
        >
          <span className="text-[11px] font-extrabold tracking-tight text-slate-800 dark:text-slate-100">
            {idx.name}
          </span>
          <span className="text-[11px] font-mono font-bold text-slate-900 dark:text-white">
            {hasValue ? fmtIndexValue(idx.last_value, 2) : '—'}
          </span>
          {hasValue && (
            <span className={`text-[11px] font-mono font-semibold ${deltaCls}`}>
              {isUp ? '+' : ''}
              {fmtIndexValue(absChg, 2)} ({isUp ? '+' : ''}
              {pctChg.toFixed(2)}%)
            </span>
          )}
          <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${badge.cls}`}>
            {badge.label}
          </span>
        </Link>
      );
    });

  return (
    <section
      aria-label="Global market indices ticker"
      className="wt-ticker-container relative z-20 w-full overflow-hidden border-y border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-[#111927]/90 backdrop-blur-md select-none"
    >
      <div className="wt-ticker-track">
        <div className="flex items-center">{renderTrack('a')}</div>
        <div className="flex items-center" aria-hidden="true">
          {renderTrack('b')}
        </div>
      </div>
    </section>
  );
};
