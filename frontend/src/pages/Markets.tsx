import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Asset, Bar, CryptoPairQuote, MarketStatus, PortfolioSummary, User } from '../types';
import { api } from '../api/client';
import { PriceChart } from '../components/PriceChart';
import { OrderTicket } from '../components/OrderTicket';
import { CryptoMarketStrip } from '../components/CryptoMarketStrip';
import { MarketsSubNav } from '../components/MarketsSubNav';
import { fmtMoney, fmtPct, toNum } from '../utils/format';

interface MarketsProps {
  user?: User | null;
  portfolio: PortfolioSummary | null;
  initialAssets?: Asset[];
  onRefreshPortfolio: () => void;
}

export const Markets: React.FC<MarketsProps> = ({
  user,
  portfolio,
  initialAssets = [],
  onRefreshPortfolio,
}) => {
  const [searchParams] = useSearchParams();
  const [assets, setAssets] = useState<Asset[]>(initialAssets);
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const [cryptoSearchQuery, setCryptoSearchQuery] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(initialAssets[0] || null);
  const [bars, setBars] = useState<Bar[]>([]);
  const [interval, setInterval] = useState('1D');
  const [watchlistIds, setWatchlistIds] = useState<number[]>([]);
  const [showOrderTicket, setShowOrderTicket] = useState(false);
  const [ticketInitialSide, setTicketInitialSide] = useState<'BUY' | 'SELL'>('BUY');
  const [loadingBars, setLoadingBars] = useState(false);
  const [marketTab, setMarketTab] = useState<'equities' | 'crypto'>(
    searchParams.get('tab') === 'crypto' ? 'crypto' : 'equities'
  );

  // Crypto Terminal state
  const [cryptoQuotes, setCryptoQuotes] = useState<CryptoPairQuote[]>([]);
  const [selectedCrypto, setSelectedCrypto] = useState<CryptoPairQuote | null>(null);
  const [cryptoBars, setCryptoBars] = useState<Bar[]>([]);
  const [cryptoInterval, setCryptoInterval] = useState<string>('1m');
  const [loadingCryptoBars, setLoadingCryptoBars] = useState<boolean>(false);
  const [cryptoStatus, setCryptoStatus] = useState<MarketStatus | null>(null);
  const [cryptoError, setCryptoError] = useState<string | null>(null);
  const [showCryptoOrderTicket, setShowCryptoOrderTicket] = useState<boolean>(false);
  const [cryptoInitialSide, setCryptoInitialSide] = useState<'BUY' | 'SELL'>('BUY');

  useEffect(() => {
    if (searchParams.get('tab') === 'crypto') {
      setMarketTab('crypto');
    }
  }, [searchParams]);

  useEffect(() => {
    loadAssets();
  }, []);

  const refreshCryptoQuotes = async () => {
    try {
      const [quotes, status] = await Promise.all([
        api.getCryptoUniverseQuotes(),
        api.getCryptoMarketStatus().catch(() => null),
      ]);
      setCryptoQuotes(quotes);
      if (status) setCryptoStatus(status);
      setSelectedCrypto((curr) => {
        if (!quotes.length) return null;
        if (curr) {
          return quotes.find((q) => q.symbol === curr.symbol) || quotes[0];
        }
        return quotes[0];
      });
    } catch (err: any) {
      setCryptoError(err?.message || 'Failed to load crypto market data.');
    }
  };

  useEffect(() => {
    if (marketTab !== 'crypto') return;
    let active = true;
    const loadCrypto = async () => {
      setCryptoError(null);
      try {
        const [quotes, status] = await Promise.all([
          api.getCryptoUniverseQuotes(),
          api.getCryptoMarketStatus().catch(() => null),
        ]);
        if (!active) return;
        setCryptoQuotes(quotes);
        if (status) setCryptoStatus(status);
        setSelectedCrypto((curr) => {
          if (!quotes.length) return null;
          if (curr) {
            return quotes.find((q) => q.symbol === curr.symbol) || quotes[0];
          }
          return quotes[0];
        });
      } catch (err: any) {
        if (active) setCryptoError(err?.message || 'Failed to load crypto market data.');
      }
    };
    loadCrypto();
    return () => {
      active = false;
    };
  }, [marketTab]);

  useEffect(() => {
    if (marketTab !== 'crypto' || !selectedCrypto?.symbol) return;
    let active = true;
    setLoadingCryptoBars(true);
    const rangeByInterval: Record<string, string> = {
      '1m': '6h',
      '5m': '2d',
      '15m': '5d',
      '30m': '10d',
      '1h': '21d',
      '4h': '60d',
      '1d': '120d',
    };
    api
      .getCryptoBars(selectedCrypto.symbol, cryptoInterval, rangeByInterval[cryptoInterval] || '6h')
      .then((b) => {
        if (active) setCryptoBars(b);
      })
      .catch((err: any) => {
        if (active) setCryptoError(err?.message || 'Failed to load crypto candles.');
      })
      .finally(() => {
        if (active) setLoadingCryptoBars(false);
      });
    return () => {
      active = false;
    };
  }, [marketTab, selectedCrypto?.symbol, cryptoInterval]);

  useEffect(() => {
    if (user || api.getToken()) {
      loadWatchlist();
    } else {
      setWatchlistIds([]);
    }
  }, [user]);

  const loadAssets = async () => {
    try {
      const list = await api.getAssets();
      setAssets(list);
      const symbolParam = searchParams.get('symbol');
      if (symbolParam) {
        const found = list.find((a) => a.symbol.toUpperCase() === symbolParam.toUpperCase());
        if (found) setSelectedAsset(found);
        else if (list.length > 0) setSelectedAsset(list[0]);
      } else if (list.length > 0 && !selectedAsset) {
        setSelectedAsset(list[0]);
      }
    } catch (err) {
      console.error('Failed to load assets', err);
    }
  };

  const loadWatchlist = async () => {
    try {
      const items = await api.getWatchlist();
      setWatchlistIds(items.map((i) => i.asset_id));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (selectedAsset?.id) {
      loadBars(selectedAsset.id, interval);
      api
        .getAsset(selectedAsset.id)
        .then((fresh) => {
          setSelectedAsset((curr) => (curr && curr.id === fresh.id ? fresh : curr));
          setAssets((prev) => prev.map((a) => (a.id === fresh.id ? fresh : a)));
        })
        .catch(() => {
          // ignore transient quote refresh failure
        });
    }
  }, [selectedAsset?.id, interval]);

  const loadBars = async (assetId: number, res: string) => {
    setLoadingBars(true);
    try {
      const b = await api.getAssetBars(assetId, res);
      setBars(b);
    } catch (err) {
      console.error('Failed to load bars', err);
    } finally {
      setLoadingBars(false);
    }
  };

  const toggleWatchlist = async (assetId: number) => {
    try {
      if (watchlistIds.includes(assetId)) {
        await api.removeFromWatchlist(assetId);
        setWatchlistIds(watchlistIds.filter((id) => id !== assetId));
      } else {
        await api.addToWatchlist(assetId);
        setWatchlistIds([...watchlistIds, assetId]);
      }
    } catch (err) {
      console.error('Watchlist toggle failed', err);
    }
  };

  const filteredAssets = assets.filter(
    (a) =>
      a.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const price = selectedAsset
    ? toNum(selectedAsset.current_price) || 1000
    : 1000;
  const change = selectedAsset ? toNum(selectedAsset.change_24h) : 0;
  const changePct = selectedAsset ? toNum(selectedAsset.change_24h) : 0;
  const isPositive = change >= 0;
  const isWatchlisted = selectedAsset ? watchlistIds.includes(selectedAsset.id) : false;

  const dayLow = selectedAsset ? toNum(selectedAsset.low_24h) || price * 0.985 : price * 0.985;
  const dayHigh = selectedAsset ? toNum(selectedAsset.high_24h) || price * 1.015 : price * 1.015;

  return (
    <div className="flex flex-col w-full pb-16 space-y-6 animate-in fade-in duration-150">
      <MarketsSubNav />
      {/* Market Category Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">Market Terminals</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Switch between Indian equities trading simulation and global crypto spot feeds
          </p>
        </div>

        <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-2xl sm:rounded-full border border-slate-200 shadow-2xs self-start sm:self-auto gap-1">
          <button
            type="button"
            onClick={() => setMarketTab('equities')}
            className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-bold transition-all ${
              marketTab === 'equities'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">show_chart</span>
            <span>NSE Equities ({assets.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMarketTab('crypto')}
            className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-bold transition-all ${
              marketTab === 'crypto'
                ? 'bg-amber-400 text-slate-950 shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">currency_bitcoin</span>
            <span>Crypto Markets ({cryptoQuotes.length || 7})</span>
          </button>
        </div>
      </div>

      {marketTab === 'crypto' ? (
        <div className="space-y-4 sm:space-y-6">
          {/* Mobile / Tablet Quick Pair Switcher */}
          {cryptoQuotes.length > 0 && (
            <div className="lg:hidden flex items-center gap-2 overflow-x-auto pb-1">
              {cryptoQuotes.map((cq) => {
                const isSelected = selectedCrypto?.symbol === cq.symbol;
                return (
                  <button
                    key={`mob-${cq.symbol}`}
                    type="button"
                    onClick={() => setSelectedCrypto(cq)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-mono font-bold border transition-all ${
                      isSelected
                        ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {cq.base_asset} • ₹{fmtMoney(cq.price_inr ?? cq.price, (cq.price_inr ?? cq.price) < 100 ? 2 : 0)}
                  </button>
                );
              })}
            </div>
          )}

          {cryptoError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {cryptoError}
            </div>
          )}

          {selectedCrypto && (
            <header className="bg-white rounded-[28px] border border-slate-200/90 p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 sm:gap-6 shadow-sm">
              <div className="flex flex-wrap items-center gap-6">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center font-black text-base text-amber-700 shadow-2xs">
                    {selectedCrypto.base_asset}
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl font-black text-slate-900 tracking-tight">
                        {selectedCrypto.symbol}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-mono font-bold text-slate-700 uppercase">
                        {selectedCrypto.exchange}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold uppercase ${
                          selectedCrypto.data_status === 'live'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}
                      >
                        {selectedCrypto.data_status}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 mt-0.5">
                      {selectedCrypto.name} • Spot: ${fmtMoney(selectedCrypto.price, selectedCrypto.price < 5 ? 4 : 2)} {selectedCrypto.quote_currency}
                      {selectedCrypto.fx_rate_inr ? ` × ₹${selectedCrypto.fx_rate_inr.toFixed(2)}` : ''} • Observed{' '}
                      {new Date(selectedCrypto.observed_at).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                </div>

                <div className="h-10 w-px bg-slate-200 hidden md:block"></div>

                <div className="flex items-baseline gap-3 font-mono">
                  <span className="text-3xl font-black text-slate-900 tracking-tight">
                    ₹{fmtMoney(selectedCrypto.price_inr ?? selectedCrypto.price, (selectedCrypto.price_inr ?? selectedCrypto.price) < 100 ? 4 : 2)}
                  </span>
                  <span className="text-xs font-bold text-slate-400 uppercase">INR</span>
                  {selectedCrypto.change_percent != null && (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${
                        selectedCrypto.change_percent >= 0
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {selectedCrypto.change_percent >= 0 ? '+' : ''}
                      {fmtPct(selectedCrypto.change_percent)}% (24h)
                    </span>
                  )}
                </div>

                {(selectedCrypto.bid_inr || selectedCrypto.ask_inr) && (
                  <div className="hidden xl:flex items-center gap-4 text-xs font-mono text-slate-500 pl-2">
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase text-slate-400 font-bold">Best Bid / Ask (INR)</span>
                      <span className="text-slate-900 font-semibold">
                        ₹{fmtMoney(selectedCrypto.bid_inr || 0, (selectedCrypto.price_inr ?? 0) < 100 ? 4 : 2)} / ₹
                        {fmtMoney(selectedCrypto.ask_inr || 0, (selectedCrypto.price_inr ?? 0) < 100 ? 4 : 2)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
                <div className="px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-xs font-mono font-bold">
                  Cash: ₹{fmtMoney(portfolio ? toNum(portfolio.available_cash) : 1000000, 2)}
                </div>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-mono font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>{cryptoStatus?.is_open !== false ? '24/7 OPEN' : 'CRYPTO'}</span>
                </div>
                {selectedCrypto.asset_id && (
                  <button
                    type="button"
                    onClick={() => toggleWatchlist(selectedCrypto.asset_id!)}
                    className={`p-2 rounded-full transition-all border ${
                      watchlistIds.includes(selectedCrypto.asset_id)
                        ? 'bg-amber-50 border-amber-300 text-amber-600'
                        : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-700'
                    }`}
                    title={watchlistIds.includes(selectedCrypto.asset_id) ? 'In Watchlist' : 'Add to Watchlist'}
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {watchlistIds.includes(selectedCrypto.asset_id) ? 'star' : 'star_border'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!selectedCrypto.asset_id}
                  onClick={() => {
                    setCryptoInitialSide('BUY');
                    setShowCryptoOrderTicket(true);
                  }}
                  className="px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-md shadow-emerald-500/20 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">bolt</span>
                  <span>Buy</span>
                </button>
                <button
                  type="button"
                  disabled={!selectedCrypto.asset_id}
                  onClick={() => {
                    setCryptoInitialSide('SELL');
                    setShowCryptoOrderTicket(true);
                  }}
                  className="px-5 py-2.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white font-black text-xs transition-all shadow-md shadow-rose-500/20 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <span>Sell</span>
                </button>
              </div>
            </header>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-6">
              {loadingCryptoBars ? (
                <div className="h-80 w-full flex items-center justify-center bg-white rounded-[28px] border border-slate-200/90 shadow-sm text-slate-400 text-xs">
                  Loading crypto candles...
                </div>
              ) : selectedCrypto ? (
                <PriceChart
                  bars={cryptoBars}
                  symbol={selectedCrypto.symbol}
                  currency={selectedCrypto.quote_currency}
                  interval={cryptoInterval}
                  intervals={['1m', '5m', '15m', '30m', '1h', '4h', '1d']}
                  onIntervalChange={setCryptoInterval}
                />
              ) : null}

              <CryptoMarketStrip />
            </div>

            <div className="lg:col-span-4 space-y-6">
              <div className="bg-white rounded-[28px] border border-slate-200/90 p-6 shadow-sm">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
                  <span className="text-sm font-black text-slate-900">Crypto Universe</span>
                  <span className="text-[10px] font-mono font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full uppercase">
                    {cryptoQuotes.length} Pairs
                  </span>
                </div>
                <input
                  type="text"
                  value={cryptoSearchQuery}
                  onChange={(e) => setCryptoSearchQuery(e.target.value)}
                  placeholder="Search crypto (BTC, ETH, SOL)..."
                  className="w-full mb-3 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                />
                <div className="space-y-2">
                  {cryptoQuotes
                    .filter(
                      (cq) =>
                        cq.symbol.toLowerCase().includes(cryptoSearchQuery.toLowerCase()) ||
                        cq.name.toLowerCase().includes(cryptoSearchQuery.toLowerCase())
                    )
                    .map((cq) => {
                      const isSelected = selectedCrypto?.symbol === cq.symbol;
                      const up = (cq.change_percent ?? 0) >= 0;
                      const inrPrice = cq.price_inr ?? cq.price;
                      const decs = inrPrice < 100 ? 4 : 2;
                      return (
                        <div
                          key={cq.symbol}
                          onClick={() => setSelectedCrypto(cq)}
                          className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                            isSelected
                              ? 'bg-amber-50/70 border-amber-300 shadow-2xs'
                              : 'bg-slate-50/60 border-slate-200/70 hover:border-slate-300 hover:bg-white'
                          }`}
                        >
                          <div className="flex flex-col">
                            <span className="font-bold text-xs text-slate-900">{cq.symbol}</span>
                            <span className="text-[10px] text-slate-500">
                              {cq.name} • ${fmtMoney(cq.price, cq.price < 5 ? 4 : 2)}
                            </span>
                          </div>
                          <div className="flex flex-col text-right font-mono">
                            <span className="text-xs font-bold text-slate-900">
                              ₹{fmtMoney(inrPrice, decs)}
                            </span>
                            {cq.change_percent != null && (
                              <span
                                className={`text-[10px] font-bold ${
                                  up ? 'text-emerald-600' : 'text-rose-600'
                                }`}
                              >
                                {up ? '+' : ''}
                                {fmtPct(cq.change_percent)}%
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </div>

          {/* Separation Disclosure Card */}
          <div className="bg-amber-50/60 rounded-[28px] p-6 border border-amber-200/80 shadow-sm">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <span className="material-symbols-outlined text-[20px]">shield</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Unified ₹10,00,000 Paper Account Policy</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Both NSE Equities and Crypto Spot trades share your single ₹10,00,000.00 INR paper account. Crypto quotes are fetched live from Binance (with Coinbase/Kraken fallback) and converted transparently to INR using the live USD/INR reference rate. Account balance resets are allowed once every 7 days.
                </p>
              </div>
            </div>
          </div>

          {showCryptoOrderTicket && selectedCrypto && selectedCrypto.asset_id && (
            <OrderTicket
              asset={{
                id: selectedCrypto.asset_id,
                symbol: selectedCrypto.symbol,
                name: selectedCrypto.name,
                asset_type: 'crypto',
                market: 'crypto',
                exchange: selectedCrypto.exchange,
                quote_currency: 'INR',
                current_price: selectedCrypto.price_inr ?? selectedCrypto.price,
                change_24h: selectedCrypto.change_percent ?? 0,
                high_24h: selectedCrypto.high_inr ?? selectedCrypto.price_inr ?? selectedCrypto.price,
                low_24h: selectedCrypto.low_inr ?? selectedCrypto.price_inr ?? selectedCrypto.price,
                volume_24h: selectedCrypto.volume ?? 0,
                data_status: selectedCrypto.data_status,
                last_updated_at: selectedCrypto.observed_at,
              }}
              initialSide={cryptoInitialSide}
              spotReference={{
                priceUsd: selectedCrypto.price,
                quoteCurrency: selectedCrypto.quote_currency,
                fxRateInr: selectedCrypto.fx_rate_inr ?? 92.715,
              }}
              availableCash={portfolio ? toNum(portfolio.available_cash) : 1000000}
              availablePositionQty={
                portfolio?.positions?.find((p) => p.asset_id === selectedCrypto.asset_id)?.quantity ?? 0
              }
              portfolio={portfolio}
              onClose={() => setShowCryptoOrderTicket(false)}
              onOrderSuccess={() => {
                onRefreshPortfolio();
                refreshCryptoQuotes();
              }}
            />
          )}
        </div>
      ) : (
        <>
          {/* Mobile / Tablet Quick Stock Switcher */}
          {assets.length > 0 && (
            <div className="lg:hidden flex items-center gap-2 overflow-x-auto pb-1">
              {assets.map((a) => {
                const isSelected = selectedAsset?.id === a.id;
                return (
                  <button
                    key={`mob-${a.id}`}
                    type="button"
                    onClick={() => setSelectedAsset(a)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-mono font-bold border transition-all ${
                      isSelected
                        ? 'bg-emerald-500 text-slate-950 border-emerald-500 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {a.symbol} • ₹{fmtMoney(a.current_price, 0)}
                  </button>
                );
              })}
            </div>
          )}

          {/* Top Stock Detail Header */}
          {selectedAsset && (
            <header className="bg-white rounded-[28px] border border-slate-200/90 p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 sm:gap-6 relative overflow-hidden shadow-sm">
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center font-black text-lg text-emerald-700 shadow-2xs">
                {selectedAsset.symbol.slice(0, 2)}
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-black text-slate-900 tracking-tight">
                    {selectedAsset.symbol}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-mono font-bold text-slate-600 uppercase">
                    {selectedAsset.exchange || 'NSE'}:EQ
                  </span>
                  <span
                    className={`hidden sm:inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold uppercase ${
                      selectedAsset.data_status === 'delayed' || selectedAsset.data_status === 'live'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : selectedAsset.data_status === 'historical'
                        ? 'bg-amber-50 border-amber-200 text-amber-700'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    {selectedAsset.data_status}
                  </span>
                </div>
                <span className="text-xs text-slate-500 mt-0.5">
                  {selectedAsset.name} • Updated{' '}
                  {new Date(selectedAsset.last_updated_at).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>

            <div className="h-10 w-px bg-slate-200 hidden md:block"></div>

            {/* Price Block */}
            <div className="flex items-baseline gap-3 font-mono">
              <span className="text-3xl font-black text-slate-900 tracking-tight">
                ₹{fmtMoney(price)}
              </span>
              <div
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${
                  isPositive
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {isPositive ? 'arrow_drop_up' : 'arrow_drop_down'}
                </span>
                <span>
                  {isPositive ? '+' : ''}{fmtPct(changePct)}% (24h)
                </span>
              </div>
            </div>

            {/* Quick Metrics */}
            <div className="hidden xl:flex items-center gap-4 text-xs font-mono text-slate-500 pl-2">
              <div className="flex flex-col">
                <span className="text-[10px] uppercase text-slate-400 font-bold">Session Range</span>
                <span className="text-slate-900 font-semibold">
                  ₹{fmtMoney(dayLow, 2)} – ₹{fmtMoney(dayHigh, 2)}
                </span>
              </div>
              <div className="h-6 w-px bg-slate-200"></div>
              <div className="flex flex-col">
                <span className="text-[10px] uppercase text-slate-400 font-bold">Session Volume</span>
                <span className="text-slate-900 font-semibold">
                  {toNum(selectedAsset.volume_24h).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => toggleWatchlist(selectedAsset.id)}
              className={`p-2.5 rounded-full transition-all border ${
                isWatchlisted
                  ? 'bg-amber-50 border-amber-300 text-amber-600 shadow-2xs'
                  : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
              title={isWatchlisted ? 'In Watchlist' : 'Add to Watchlist'}
            >
              <span className="material-symbols-outlined text-[20px]">
                {isWatchlisted ? 'star' : 'star_border'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTicketInitialSide('BUY');
                setShowOrderTicket(true);
              }}
              className="px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-md shadow-emerald-500/20 flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[16px]">bolt</span>
              <span>Buy</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTicketInitialSide('SELL');
                setShowOrderTicket(true);
              }}
              className="px-5 py-2.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white font-black text-xs transition-all shadow-md shadow-rose-500/20 flex items-center gap-1.5"
            >
              <span>Sell</span>
            </button>
          </div>
        </header>
      )}

      {/* Main Terminal Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 8-col: Terminal View (Chart + L2 Order Book + Fundamentals) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Candlestick / Line Chart */}
          {loadingBars ? (
            <div className="h-80 w-full flex items-center justify-center bg-white rounded-[28px] border border-slate-200/90 shadow-sm text-slate-400 text-xs">
              Streaming candles...
            </div>
          ) : selectedAsset ? (
            <PriceChart
              bars={bars}
              symbol={selectedAsset.symbol}
              currency={selectedAsset.quote_currency}
              interval={interval}
              onIntervalChange={setInterval}
            />
          ) : null}

          {/* Real Session Market Summary */}
          {selectedAsset && (
            <div className="bg-white rounded-[28px] border border-slate-200/90 p-6 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-slate-900">Session Market Summary</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-[9px] font-bold uppercase">
                    {selectedAsset.data_status}
                  </span>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  Observed: {new Date(selectedAsset.last_updated_at).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs font-mono">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] uppercase text-slate-500 font-bold block mb-1">
                    Mark Price
                  </span>
                  <span className="text-base font-bold text-slate-900 block">
                    ₹{fmtMoney(price)}
                  </span>
                  <span className="text-[10px] text-slate-500">{selectedAsset.quote_currency}</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] uppercase text-slate-500 font-bold block mb-1">
                    Day Low
                  </span>
                  <span className="text-base font-bold text-slate-900 block">
                    ₹{fmtMoney(dayLow)}
                  </span>
                  <span className="text-[10px] text-slate-500">Session floor</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] uppercase text-slate-500 font-bold block mb-1">
                    Day High
                  </span>
                  <span className="text-base font-bold text-slate-900 block">
                    ₹{fmtMoney(dayHigh)}
                  </span>
                  <span className="text-[10px] text-slate-500">Session peak</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] uppercase text-slate-500 font-bold block mb-1">
                    Volume
                  </span>
                  <span className="text-base font-bold text-slate-900 block">
                    {(toNum(selectedAsset.volume_24h) / 100000).toFixed(2)}L
                  </span>
                  <span className="text-[10px] text-slate-500">Shares traded</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] uppercase text-slate-500 font-bold block mb-1">
                    24h Change
                  </span>
                  <span
                    className={`text-base font-bold block ${
                      isPositive ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {isPositive ? '+' : ''}
                    {fmtPct(changePct)}%
                  </span>
                  <span className="text-[10px] text-slate-500">{selectedAsset.exchange}</span>
                </div>
              </div>
            </div>
          )}

          {/* Paper Trading Execution Rules */}
          <div className="bg-white rounded-[28px] border border-slate-200/90 p-6 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <span className="text-sm font-black text-slate-900">Paper Trading Execution Rules</span>
              <span className="text-xs font-mono text-emerald-700 font-semibold">Virtual Cash Policy</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] font-mono uppercase text-slate-500 font-bold block mb-1">
                  Simulated Slippage
                </span>
                <span className="text-sm font-bold text-slate-900 font-mono block">0.05% (5 bps)</span>
                <p className="text-[11px] text-slate-500 mt-1">
                  Applied on Market fills (+0.05% buy, -0.05% sell) to teach realistic spread impact.
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] font-mono uppercase text-slate-500 font-bold block mb-1">
                  Brokerage &amp; STT
                </span>
                <span className="text-sm font-bold text-slate-900 font-mono block">min(₹20, 0.03%) + 0.05%</span>
                <p className="text-[11px] text-slate-500 mt-1">
                  Deducted on every executed order inside the append-only ledger.
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] font-mono uppercase text-slate-500 font-bold block mb-1">
                  Data Source Policy
                </span>
                <span className="text-sm font-bold text-slate-900 font-mono block">Yahoo Finance / NSE</span>
                <p className="text-[11px] text-slate-500 mt-1">
                  Uses real NSE market prices &amp; OHLCV candles; outside 09:15–15:30 IST shows last close.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right 4-col: Symbols List */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white rounded-[28px] border border-slate-200/90 p-6 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <span className="text-sm font-black text-slate-900">NSE Liquid Equities</span>
              <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full uppercase">
                {filteredAssets.length} Active
              </span>
            </div>

            {/* Filter Search */}
            <div className="relative mb-3">
              <span className="material-symbols-outlined text-slate-400 text-[18px] absolute left-3 top-2.5">
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search symbol..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 border border-slate-200 focus:outline-none focus:border-emerald-500 focus:bg-white transition-colors"
              />
            </div>

            {/* Instruments stack */}
            <div className="space-y-2 max-h-[520px] overflow-y-auto">
              {filteredAssets.map((asset) => {
                const isSelected = selectedAsset?.id === asset.id;
                const aPrice = toNum(asset.current_price) || 1000;
                const aChange = toNum(asset.change_24h);
                const aChangePct = toNum(asset.change_24h);
                const aUp = aChange >= 0;
                const inWatchlist = watchlistIds.includes(asset.id);

                return (
                  <div
                    key={asset.id}
                    onClick={() => setSelectedAsset(asset)}
                    className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between group ${
                      isSelected
                        ? 'bg-emerald-50/70 border-emerald-300 shadow-2xs'
                        : 'bg-slate-50/60 border-slate-200/70 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWatchlist(asset.id);
                        }}
                        className={`p-1 rounded-lg transition-colors ${
                          inWatchlist ? 'text-amber-500' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          {inWatchlist ? 'star' : 'star_border'}
                        </span>
                      </button>
                      <div className="flex flex-col">
                        <span className="font-bold text-xs text-slate-900 group-hover:text-emerald-600 transition-colors">
                          {asset.symbol}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate max-w-[120px]">
                          {asset.name}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col text-right font-mono">
                      <span className="text-xs font-bold text-slate-900">₹{fmtMoney(aPrice)}</span>
                      <span
                        className={`text-[10px] font-bold ${
                          aUp ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {aUp ? '+' : ''}
                        {fmtPct(aChangePct)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Order Ticket Modal */}
      {marketTab === 'equities' && showOrderTicket && selectedAsset && (
        <OrderTicket
          asset={selectedAsset}
          initialSide={ticketInitialSide}
          availableCash={portfolio ? toNum(portfolio.available_cash) : 1000000}
          availablePositionQty={
            portfolio?.positions?.find((p) => p.asset_id === selectedAsset.id)?.quantity ?? 0
          }
          portfolio={portfolio}
          onClose={() => setShowOrderTicket(false)}
          onOrderSuccess={() => {
            onRefreshPortfolio();
            loadAssets();
          }}
        />
      )}
        </>
      )}
    </div>
  );
};
