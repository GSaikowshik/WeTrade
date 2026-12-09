import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { Asset, InstrumentWatchlistItem, User } from '../types';
import { fmtCurrencyValue, fmtMoney, toNum } from '../utils/format';
import { InstrumentStatusBadge } from '../components/InstrumentStatusBadge';

interface WatchlistPageProps {
  user: User | null;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

export const WatchlistPage: React.FC<WatchlistPageProps> = ({ user, onOpenAuth }) => {
  const [items, setItems] = useState<InstrumentWatchlistItem[]>([]);
  const [legacyAssets, setLegacyAssets] = useState<{ id: number; asset_id: number; asset: Asset; created_at: string }[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadWatchlist = async () => {
    if (!user && !api.getToken()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [instList, assetList] = await Promise.all([
        api.getInstrumentWatchlist().catch(() => []),
        api.getWatchlist().catch(() => []),
      ]);
      setItems(instList);
      setLegacyAssets(assetList);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWatchlist();
  }, [user]);

  const handleRemoveInstrument = async (instrumentId: number) => {
    try {
      await api.removeInstrumentFromWatchlist(instrumentId);
      setItems((prev) => prev.filter((i) => i.instrument_id !== instrumentId));
    } catch (err) {
      console.error('Failed to remove instrument from watchlist', err);
    }
  };

  const handleRemoveLegacy = async (assetId: number) => {
    try {
      await api.removeFromWatchlist(assetId);
      setLegacyAssets((prev) => prev.filter((i) => i.asset_id !== assetId));
    } catch (err) {
      console.error('Failed to remove asset from watchlist', err);
    }
  };

  if (!user && !api.getToken()) {
    return (
      <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200 dark:border-white/10 p-10 text-center space-y-4">
        <span className="material-symbols-outlined text-4xl text-emerald-500">star</span>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">Your Market Watchlist</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Sign in to save Indian stocks, US stocks, and global market indices to your personal watchlist.
        </p>
        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={() => onOpenAuth?.('login')}
            className="px-5 py-2.5 rounded-full bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
          >
            Sign In
          </button>
          <Link
            to="/markets/overview"
            className="px-5 py-2.5 rounded-full border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
          >
            Explore Markets
          </Link>
        </div>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filteredItems = items.filter(
    (i) =>
      !q ||
      i.instrument.symbol.toLowerCase().includes(q) ||
      i.instrument.name.toLowerCase().includes(q) ||
      i.instrument.exchange.toLowerCase().includes(q)
  );
  const filteredLegacy = legacyAssets.filter(
    (a) =>
      (!q || a.asset.symbol.toLowerCase().includes(q) || a.asset.name.toLowerCase().includes(q)) &&
      !items.some((i) => i.instrument.asset_id === a.asset_id)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Watchlist</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track your saved Indian, US, and global indices and stocks
          </p>
        </div>

        <div className="flex items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter watchlist..."
            className="px-4 py-2 rounded-full bg-white dark:bg-dark-surface border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
          />
          <Link
            to="/markets/overview"
            className="px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 whitespace-nowrap"
          >
            + Add Instruments
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
      ) : filteredItems.length === 0 && filteredLegacy.length === 0 ? (
        <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200 dark:border-white/10 p-10 text-center space-y-3">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">No watchlist instruments yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Browse Indian stocks, US stocks, or global indices and click the star icon to follow them here.
          </p>
          <Link
            to="/markets/indices"
            className="inline-flex items-center px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-bold"
          >
            Explore Indices & Stocks
          </Link>
        </div>
      ) : (
        <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200 dark:border-white/10 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/10 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-3.5 px-5">Instrument</th>
                  <th className="py-3.5 px-4">Type / Exchange</th>
                  <th className="py-3.5 px-4 text-right">Last Value</th>
                  <th className="py-3.5 px-4 text-right">Change</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
                {filteredItems.map((row) => {
                  const inst = row.instrument;
                  const detailPath =
                    inst.instrument_type === 'INDEX'
                      ? `/markets/indices/${encodeURIComponent(inst.symbol)}`
                      : `/markets/stocks/${encodeURIComponent(inst.symbol)}?exchange=${encodeURIComponent(inst.exchange)}`;
                  const pct = inst.percentage_change ?? 0;
                  const isUp = pct >= 0;
                  const hasVal = inst.last_value !== null && inst.last_value !== undefined;
                  return (
                    <tr key={`inst-${row.id}`} className="hover:bg-slate-50/80 dark:hover:bg-white/5">
                      <td className="py-3.5 px-5">
                        <Link to={detailPath} className="font-bold text-slate-900 dark:text-white hover:text-emerald-600">
                          {inst.name}
                        </Link>
                        <p className="text-[11px] text-slate-400 font-mono">{inst.symbol}</p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400">
                        {inst.instrument_type} · {inst.exchange}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {hasVal ? fmtCurrencyValue(inst.last_value, inst.currency) : '—'}
                      </td>
                      <td className={`py-3.5 px-4 text-right font-mono font-bold ${hasVal ? (isUp ? 'text-emerald-600' : 'text-rose-600') : 'text-slate-400'}`}>
                        {hasVal ? `${isUp ? '+' : ''}${pct.toFixed(2)}%` : '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <InstrumentStatusBadge
                          marketStatus={inst.market_status}
                          dataType={inst.data_type}
                          isStale={inst.is_stale}
                          isSupported={inst.is_supported}
                          hasValue={hasVal}
                        />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveInstrument(inst.instrument_id)}
                          className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredLegacy.map((row) => {
                  const pct = toNum(row.asset.change_24h);
                  const isUp = pct >= 0;
                  return (
                    <tr key={`legacy-${row.id}`} className="hover:bg-slate-50/80 dark:hover:bg-white/5">
                      <td className="py-3.5 px-5">
                        <Link
                          to={`/markets?symbol=${encodeURIComponent(row.asset.symbol)}`}
                          className="font-bold text-slate-900 dark:text-white hover:text-emerald-600"
                        >
                          {row.asset.name}
                        </Link>
                        <p className="text-[11px] text-slate-400 font-mono">{row.asset.symbol}</p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400">
                        EQUITY · {row.asset.exchange}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                        ₹{fmtMoney(row.asset.current_price)}
                      </td>
                      <td className={`py-3.5 px-4 text-right font-mono font-bold ${isUp ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {isUp ? '+' : ''}{pct.toFixed(2)}%
                      </td>
                      <td className="py-3.5 px-4">
                        <InstrumentStatusBadge dataType={row.asset.data_status} marketStatus="open" />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveLegacy(row.asset_id)}
                          className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
