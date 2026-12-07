import React, { useState } from 'react';
import { PortfolioSummary, Asset } from '../types';
import { OrderTicket } from '../components/OrderTicket';
import { fmtMoney, fmtPct, toNum } from '../utils/format';

interface PortfolioPageProps {
  portfolio: PortfolioSummary | null;
  assets: Asset[];
  onRefreshPortfolio: () => void;
  onResetSimulation?: () => void;
}

export const PortfolioPage: React.FC<PortfolioPageProps> = ({
  portfolio,
  assets,
  onRefreshPortfolio,
  onResetSimulation,
}) => {
  const [selectedAssetForTrade, setSelectedAssetForTrade] = useState<Asset | null>(null);
  const [tradeInitialSide, setTradeInitialSide] = useState<'BUY' | 'SELL'>('BUY');

  const totalValue = portfolio ? toNum(portfolio.total_portfolio_value) : 1000000;
  const cash = portfolio ? toNum(portfolio.available_cash) : 1000000;
  const holdingsValue = toNum(portfolio?.total_market_value);
  const unrealized = toNum(portfolio?.total_unrealized_pnl);
  const unrealizedPct = toNum(portfolio?.total_unrealized_return_pct);
  const realized = toNum(portfolio?.total_realized_pnl);
  const fees = toNum(portfolio?.total_fees_paid);

  const canReset = portfolio?.can_reset !== false;
  const resetCountdown = (() => {
    if (canReset || !portfolio?.next_reset_at) return null;
    const diff = new Date(portfolio.next_reset_at).getTime() - Date.now();
    if (diff <= 0) return null;
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    return `${days}d ${hours}h`;
  })();

  const isUnrealizedUp = unrealized >= 0;
  const isRealizedUp = realized >= 0;
  const cashRatio = Math.min(100, Math.max(0, (cash / (totalValue || 1)) * 100));

  return (
    <div className="flex flex-col w-full pb-14 space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-700 font-semibold">
              Live Holdings
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
              Valuation Ledger
            </span>
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
            Virtual Portfolio
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time weighted-average cost basis, mark-to-market unrealized gains, and capital allocation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onResetSimulation && (
            <button
              type="button"
              onClick={onResetSimulation}
              className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                canReset
                  ? 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                  : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">restart_alt</span>
              <span>{canReset ? 'Reset Account (7d rule)' : `Reset in ${resetCountdown}`}</span>
            </button>
          )}
          <div className="px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Unified ₹10,00,000 INR Account</span>
          </div>
        </div>
      </div>

      {/* Metric Cards Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Portfolio Value */}
        <div className="bg-white rounded-[26px] border border-slate-200/90 p-5 flex flex-col justify-between relative overflow-hidden shadow-sm group">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span className="text-[11px] uppercase tracking-wider font-bold">Net Portfolio Worth</span>
            <span className="material-symbols-outlined text-[18px] text-slate-400">account_balance_wallet</span>
          </div>
          <div className="mt-4">
            <div className="text-3xl font-bold font-mono text-slate-900 tracking-tight">
              ₹{fmtMoney(totalValue)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 flex items-center justify-between">
              <span>Holdings: ₹{fmtMoney(holdingsValue)}</span>
              <span className="text-[11px] text-slate-400">Cash: ₹{fmtMoney(cash)}</span>
            </div>
          </div>
        </div>

        {/* Available Virtual Cash */}
        <div className="bg-white rounded-[26px] border border-slate-200/90 p-5 flex flex-col justify-between relative overflow-hidden shadow-sm group">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span className="text-[11px] uppercase tracking-wider font-bold">Available Cash</span>
            <span className="material-symbols-outlined text-[18px] text-slate-400">payments</span>
          </div>
          <div className="mt-4">
            <div className="text-3xl font-bold font-mono text-slate-900 tracking-tight">
              ₹{fmtMoney(cash)}
            </div>
            <div className="mt-2.5">
              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>Liquidity Ratio</span>
                <span className="text-slate-900 font-medium">{cashRatio.toFixed(0)}%</span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${cashRatio}%` }}
                ></div>
              </div>
            </div>
          </div>
        </div>

        {/* Unrealized P&L */}
        <div className="bg-white rounded-[26px] border border-slate-200/90 p-5 flex flex-col justify-between relative overflow-hidden shadow-sm group">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span className="text-[11px] uppercase tracking-wider font-bold">Unrealized P&amp;L</span>
            <span className="material-symbols-outlined text-[18px] text-slate-400">trending_up</span>
          </div>
          <div className="mt-4">
            <div
              className={`text-3xl font-bold font-mono tracking-tight ${
                isUnrealizedUp ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {isUnrealizedUp ? '+' : ''}₹{fmtMoney(unrealized)}
            </div>
            <div className="text-xs mt-2 flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  isUnrealizedUp
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {isUnrealizedUp ? '+' : ''}{fmtPct(unrealizedPct)}%
              </span>
              <span className="text-slate-500 text-[11px]">unbooked mark</span>
            </div>
          </div>
        </div>

        {/* Realized P&L & Fees */}
        <div className="bg-white rounded-[26px] border border-slate-200/90 p-5 flex flex-col justify-between relative overflow-hidden shadow-sm group">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span className="text-[11px] uppercase tracking-wider font-bold">Realized Net P&amp;L</span>
            <span className="material-symbols-outlined text-[18px] text-slate-400">receipt</span>
          </div>
          <div className="mt-4">
            <div
              className={`text-3xl font-bold font-mono tracking-tight ${
                isRealizedUp ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {isRealizedUp ? '+' : ''}₹{fmtMoney(realized)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">Fees &amp; Taxes Paid:</span>
              <span className="font-mono text-slate-700">₹{fmtMoney(fees)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Open Holdings Table */}
      <div className="bg-white rounded-[28px] border border-slate-200/90 p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
              Open Positions &amp; Cost Basis
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Positions tracked via strict weighted-average cost accounting
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-mono">
              {portfolio?.positions?.length ?? 0} Positions
            </span>
          </div>
        </div>

        {portfolio?.positions && portfolio.positions.length > 0 ? (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {portfolio.positions.map((pos) => {
                const posUnrealized = toNum(pos.unrealized_pnl);
                const posReturnPct = toNum(pos.unrealized_return_pct);
                const isUp = posUnrealized >= 0;
                const matchedAsset = assets.find((a) => a.id === pos.asset_id);
                const openSide = (side: 'BUY' | 'SELL') => {
                  const targetAsset: Asset = matchedAsset || {
                    id: pos.asset_id,
                    symbol: pos.symbol,
                    name: pos.name,
                    asset_type: pos.market === 'crypto' ? 'crypto' : 'equity',
                    market: pos.market || 'IN',
                    exchange: pos.exchange,
                    quote_currency: 'INR',
                    current_price: pos.current_price,
                    change_24h: 0,
                    high_24h: pos.current_price,
                    low_24h: pos.current_price,
                    volume_24h: 0,
                    data_status: 'live',
                    last_updated_at: new Date().toISOString(),
                  };
                  setTradeInitialSide(side);
                  setSelectedAssetForTrade(targetAsset);
                };
                return (
                  <div
                    key={`mob-pos-${pos.id}`}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">{pos.symbol}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                              pos.market === 'crypto'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {pos.market === 'crypto' ? 'CRYPTO' : 'NSE'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{pos.name}</p>
                      </div>
                      <div className="text-right font-mono">
                        <div className="font-bold text-sm text-slate-900">₹{fmtMoney(pos.market_value)}</div>
                        <div className={`text-[11px] font-bold ${isUp ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {isUp ? '+' : ''}₹{fmtMoney(posUnrealized)} ({isUp ? '+' : ''}{fmtPct(posReturnPct)}%)
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 text-[11px] font-mono">
                      <div>
                        <span className="text-slate-500 block">Qty</span>
                        <span className="font-semibold text-slate-900">{toNum(pos.quantity)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Avg Cost</span>
                        <span className="font-semibold text-slate-900">₹{fmtMoney(pos.average_cost)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Mark</span>
                        <span className="font-semibold text-slate-900">₹{fmtMoney(pos.current_price)}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openSide('BUY')}
                        className="py-2 rounded-full bg-emerald-50 hover:bg-emerald-500 hover:text-slate-950 text-emerald-700 border border-emerald-200 text-xs font-bold transition-all"
                      >
                        Buy More
                      </button>
                      <button
                        type="button"
                        onClick={() => openSide('SELL')}
                        className="py-2 rounded-full bg-rose-50 hover:bg-rose-500 hover:text-white text-rose-700 border border-rose-200 text-xs font-bold transition-all"
                      >
                        Sell
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto -mx-6 px-6">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-mono text-slate-500 uppercase tracking-wider h-10">
                  <th className="py-2 px-3 font-semibold">Asset</th>
                  <th className="py-2 px-3 font-semibold text-right">Shares</th>
                  <th className="py-2 px-3 font-semibold text-right">Avg Cost</th>
                  <th className="py-2 px-3 font-semibold text-right">Total Basis</th>
                  <th className="py-2 px-3 font-semibold text-right">Mark Price</th>
                  <th className="py-2 px-3 font-semibold text-right">Current Value</th>
                  <th className="py-2 px-3 font-semibold text-right">Unrealized P&amp;L</th>
                  <th className="py-2 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {portfolio.positions.map((pos) => {
                  const posUnrealized = toNum(pos.unrealized_pnl);
                  const posReturnPct = toNum(pos.unrealized_return_pct);
                  const isUp = posUnrealized >= 0;
                  const matchedAsset = assets.find((a) => a.id === pos.asset_id);

                  return (
                    <tr key={pos.id} className="hover:bg-slate-50/80 transition-colors group">
                      <td className="py-4 px-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-800 shadow-2xs">
                            {pos.symbol.slice(0, 2)}
                          </div>
                          <div className="flex flex-col">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 text-sm tracking-tight group-hover:text-emerald-600 transition-colors">
                                {pos.symbol}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                                  pos.market === 'crypto'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                              >
                                {pos.market === 'crypto' ? 'CRYPTO' : 'NSE'}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500">{pos.name}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-3 text-right font-mono font-medium text-slate-900">
                        {toNum(pos.quantity)}
                      </td>

                      <td className="py-4 px-3 text-right font-mono text-slate-700">
                        ₹{fmtMoney(pos.average_cost)}
                      </td>

                      <td className="py-4 px-3 text-right font-mono text-slate-500">
                        ₹{fmtMoney(pos.cost_basis)}
                      </td>

                      <td className="py-4 px-3 text-right font-mono font-medium text-slate-900">
                        ₹{fmtMoney(pos.current_price)}
                      </td>

                      <td className="py-4 px-3 text-right font-mono font-semibold text-slate-900">
                        ₹{fmtMoney(pos.market_value)}
                      </td>

                      <td className="py-4 px-3 text-right">
                        <div className={`font-mono font-bold text-sm ${isUp ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {isUp ? '+' : ''}₹{fmtMoney(posUnrealized)}
                        </div>
                        <div
                          className={`text-[10px] font-semibold mt-0.5 ${
                            isUp ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isUp ? '+' : ''}{fmtPct(posReturnPct)}%
                        </div>
                      </td>

                      <td className="py-4 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const targetAsset: Asset = matchedAsset || {
                                id: pos.asset_id,
                                symbol: pos.symbol,
                                name: pos.name,
                                asset_type: pos.market === 'crypto' ? 'crypto' : 'equity',
                                market: pos.market || 'IN',
                                exchange: pos.exchange,
                                quote_currency: 'INR',
                                current_price: pos.current_price,
                                change_24h: 0,
                                high_24h: pos.current_price,
                                low_24h: pos.current_price,
                                volume_24h: 0,
                                data_status: 'live',
                                last_updated_at: new Date().toISOString(),
                              };
                              setTradeInitialSide('BUY');
                              setSelectedAssetForTrade(targetAsset);
                            }}
                            className="px-3 py-1 rounded-full bg-emerald-50 hover:bg-emerald-500 hover:text-slate-950 text-emerald-700 border border-emerald-200 text-xs font-semibold transition-all"
                          >
                            Buy
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const targetAsset: Asset = matchedAsset || {
                                id: pos.asset_id,
                                symbol: pos.symbol,
                                name: pos.name,
                                asset_type: pos.market === 'crypto' ? 'crypto' : 'equity',
                                market: pos.market || 'IN',
                                exchange: pos.exchange,
                                quote_currency: 'INR',
                                current_price: pos.current_price,
                                change_24h: 0,
                                high_24h: pos.current_price,
                                low_24h: pos.current_price,
                                volume_24h: 0,
                                data_status: 'live',
                                last_updated_at: new Date().toISOString(),
                              };
                              setTradeInitialSide('SELL');
                              setSelectedAssetForTrade(targetAsset);
                            }}
                            className="px-3 py-1 rounded-full bg-rose-50 hover:bg-rose-500 hover:text-white text-rose-700 border border-rose-200 text-xs font-semibold transition-all"
                          >
                            Sell
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <div className="py-16 text-center text-slate-500 text-xs">
            <div className="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto mb-3 text-slate-400">
              <span className="material-symbols-outlined text-[28px]">pie_chart</span>
            </div>
            <p className="font-semibold text-slate-800 text-base">No active positions yet</p>
            <p className="mt-1 text-slate-500 max-w-sm mx-auto">
              You have ₹10,00,000.00 virtual INR available to allocate across NSE equities and Crypto Spot pairs.
            </p>
          </div>
        )}
      </div>

      {/* Asset Allocation Breakdown */}
      {portfolio?.allocations && portfolio.allocations.length > 0 && (
        <div className="bg-white rounded-[28px] border border-slate-200/90 p-6 space-y-5 shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Capital Diversification Breakdown
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Relative portfolio weights across cash reserves and active equities
              </p>
            </div>
            <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full uppercase tracking-wider font-semibold">
              Exposure Model
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {portfolio.allocations.map((alloc) => (
              <div
                key={alloc.symbol}
                className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex flex-col justify-between hover:border-slate-200 transition-all shadow-2xs"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-900 text-sm">{alloc.symbol}</span>
                  <span className="font-mono text-xs font-bold text-emerald-600">
                    {alloc.percentage.toFixed(1)}%
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 truncate mb-3">{alloc.name}</div>
                <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full"
                    style={{ width: `${Math.min(100, alloc.percentage)}%` }}
                  ></div>
                </div>
                <div className="mt-2 text-right text-xs font-mono text-slate-700 font-semibold">
                  ₹{fmtMoney(alloc.market_value, 0)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Order Ticket Modal */}
      {selectedAssetForTrade && (
        <OrderTicket
          asset={selectedAssetForTrade}
          initialSide={tradeInitialSide}
          availableCash={portfolio ? toNum(portfolio.available_cash) : 1000000}
          availablePositionQty={
            portfolio?.positions?.find((p) => p.asset_id === selectedAssetForTrade.id)?.quantity ?? 0
          }
          portfolio={portfolio}
          onClose={() => setSelectedAssetForTrade(null)}
          onOrderSuccess={() => {
            onRefreshPortfolio();
          }}
        />
      )}
    </div>
  );
};
