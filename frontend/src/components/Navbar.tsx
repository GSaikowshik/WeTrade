import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { User, PortfolioSummary, MarketStatus, GlobalSearchResults } from '../types';
import { api } from '../api/client';
import { fmtCurrencyValue, fmtMoney, toNum } from '../utils/format';

interface NavbarProps {
  user: User | null;
  portfolio: PortfolioSummary | null;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onLogout: () => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onResetSimulation?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  portfolio,
  theme = 'light',
  onToggleTheme,
  onLogout,
  onOpenAuth,
  onResetSimulation,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalSearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [marketStatus, setMarketStatus] = useState<MarketStatus | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadStatus = async () => {
      try {
        const ms = await api.getMarketStatus();
        if (mounted) setMarketStatus(ms);
      } catch {
        // fallback cleanly to default NSE label
      }
    };
    loadStatus();
    const timer = setInterval(loadStatus, 60000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const q = searchTerm.trim();
    if (!q) {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.globalMarketSearch(q);
        setSearchResults(res);
        setSearchOpen(true);
      } catch {
        setSearchResults(null);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const navItems = [
    { label: 'Dashboard', path: '/dashboard', icon: 'dashboard' },
    { label: 'Markets', path: '/markets', icon: 'candlestick_chart' },
    { label: 'Watchlist', path: '/watchlist', icon: 'star' },
    { label: 'Portfolio', path: '/portfolio', icon: 'pie_chart' },
    { label: 'Orders', path: '/orders', icon: 'receipt_long' },
    { label: 'Trade Journal', path: '/journal', icon: 'menu_book' },
    { label: 'Academy', path: '/learn', icon: 'school' },
  ];

  const currentNav = navItems.find((item) =>
    item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path)
  ) || { label: 'Trading Desk', path: '/dashboard' };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchTerm.trim()) {
      setSearchOpen(false);
      navigate(`/markets/stocks?q=${encodeURIComponent(searchTerm.trim())}`);
      setSearchTerm('');
    }
  };

  const totalValue = portfolio ? toNum(portfolio.total_portfolio_value) : 1000000;
  const canReset = portfolio?.can_reset !== false;
  const resetCountdownText = (() => {
    if (canReset || !portfolio?.next_reset_at) return null;
    const diffMs = new Date(portfolio.next_reset_at).getTime() - Date.now();
    if (diffMs <= 0) return null;
    const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    return `${days}d ${hours}h`;
  })();

  return (
    <>
      {/* Luminous Light / Dark Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-screen w-64 bg-white/95 dark:bg-dark-surface/95 backdrop-blur-xl border-r border-slate-200 dark:border-white/10 z-50 flex flex-col justify-between overflow-y-auto transition-transform duration-200 ease-in-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="flex flex-col">
          {/* Logo Header matching Landing Page */}
          <div className="h-[76px] px-5 flex items-center justify-between border-b border-slate-100">
            <Link to="/" className="flex items-center gap-2.5 group" onClick={() => setMobileMenuOpen(false)}>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#06825F] dark:bg-[#0A8762] text-xl font-black text-white shadow-sm group-hover:scale-105 transition-transform">
                W
              </span>
              <span>
                <span className="block text-xl font-extrabold tracking-tight text-slate-900">
                  WeTrade
                </span>
                <span className="block text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-600">
                  Learn by doing
                </span>
              </span>
            </Link>
            <button
              className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              onClick={() => setMobileMenuOpen(false)}
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="px-3 py-5 flex flex-col gap-1.5">
            {navItems.map((item) => {
              const isActive =
                item.path === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(item.path);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`wt-nav-link group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl font-medium text-xs ${
                    isActive
                      ? 'bg-emerald-50 dark:bg-emerald-500/12 dark:border dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-bold shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100/80 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <span
                      className={`material-symbols-outlined text-[19px] transition-transform duration-200 group-hover:scale-110 ${
                        isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </span>
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-all duration-200 ${
                      isActive
                        ? 'bg-emerald-500 dark:bg-emerald-400 scale-100 opacity-100'
                        : 'bg-emerald-500/70 scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-60'
                    }`}
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Virtual Account Box */}
        <div className="p-4 flex flex-col gap-3">
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 shadow-xs relative overflow-hidden">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                Practice Portfolio
              </span>
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-[9px] text-emerald-700 font-extrabold tracking-wider uppercase font-mono">
                  Live Sim
                </span>
              </div>
            </div>

            <div className="text-xl font-bold text-slate-900 tracking-tight font-mono">
              ₹{fmtMoney(totalValue)}
            </div>

            <div className="mt-2.5 pt-2 flex items-center justify-between border-t border-slate-200/60">
              <button
                type="button"
                onClick={() => {
                  if (onResetSimulation) onResetSimulation();
                  else if (!user) onOpenAuth('register');
                }}
                title={
                  canReset
                    ? 'Reset account to ₹10,00,000.00 INR (7-day cooldown)'
                    : `Reset locked for 7-day cooldown (${resetCountdownText || 'soon'} remaining)`
                }
                className={`text-[11px] font-semibold transition-colors flex items-center gap-1 ${
                  canReset
                    ? 'text-emerald-700 hover:text-emerald-800'
                    : 'text-amber-600 hover:text-amber-700'
                }`}
              >
                <span className="material-symbols-outlined text-[14px]">restart_alt</span>
                <span>{canReset ? 'Reset Balance' : `Reset in ${resetCountdownText}`}</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm z-40 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Top Header */}
      <header className="fixed top-0 left-0 md:left-64 right-0 h-[76px] bg-white/90 dark:bg-dark-surface/90 backdrop-blur-xl border-b border-slate-200 dark:border-white/10 z-40 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Mobile Toggle & Breadcrumbs */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            className="md:hidden p-2 rounded-xl text-slate-500 hover:bg-slate-100"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
          >
            <span className="material-symbols-outlined text-[20px]">menu</span>
          </button>

          <div className="hidden sm:flex items-center gap-2">
            <span className="text-xs font-medium text-slate-400">WeTrade</span>
            <span className="text-slate-300 text-xs">/</span>
            <span className="text-xs font-semibold text-slate-900">
              {currentNav.label}
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2 pl-2">
            <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[10px] uppercase font-bold tracking-wider font-mono">
              VIRTUAL ₹10,00,000
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] uppercase font-bold tracking-wider font-mono">
              NSE + CRYPTO
            </span>
          </div>
        </div>

        {/* Center: Global Market Search Bar */}
        <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0 max-w-xs md:max-w-md mx-1 sm:mx-2">
          <div className="relative flex items-center w-full">
            <span className="material-symbols-outlined absolute left-3 sm:left-3.5 text-slate-400 text-[17px]">
              search
            </span>
            <input
              type="text"
              value={searchTerm}
              onFocus={() => searchResults && setSearchOpen(true)}
              onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search stocks, indices, crypto (NIFTY, AAPL, RELIANCE)..."
              className="w-full pl-9 sm:pl-10 pr-3 sm:pr-12 py-2 sm:py-2.5 rounded-full bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 text-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 border border-slate-200 dark:border-white/10 focus:border-emerald-500 transition-all shadow-2xs"
            />
          </div>

          {searchOpen && searchTerm.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xl z-50 max-h-96 overflow-y-auto p-2 space-y-2">
              {searching ? (
                <div className="px-3 py-4 text-xs text-slate-500 text-center">Searching global markets...</div>
              ) : !searchResults || (searchResults.indices.length === 0 && searchResults.stocks.length === 0 && searchResults.crypto.length === 0) ? (
                <div className="px-3 py-4 text-xs text-slate-500 text-center">
                  No instruments found for "{searchTerm.trim()}".
                </div>
              ) : (
                <>
                  {searchResults.indices.length > 0 && (
                    <div>
                      <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Indices</p>
                      {searchResults.indices.slice(0, 5).map((idx) => (
                        <button
                          key={`idx-${idx.instrument_id}`}
                          type="button"
                          onMouseDown={() => {
                            setSearchOpen(false);
                            setSearchTerm('');
                            navigate(`/markets/indices/${encodeURIComponent(idx.symbol)}`);
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 text-left"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{idx.name}</p>
                            <p className="text-[10px] text-slate-500">{idx.exchange} · {idx.category || idx.market}</p>
                          </div>
                          <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">
                            {idx.last_value !== null && idx.last_value !== undefined ? fmtCurrencyValue(idx.last_value, idx.currency) : '—'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.stocks.length > 0 && (
                    <div>
                      <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Stocks</p>
                      {searchResults.stocks.slice(0, 6).map((stk) => (
                        <button
                          key={`stk-${stk.instrument_id}`}
                          type="button"
                          onMouseDown={() => {
                            setSearchOpen(false);
                            setSearchTerm('');
                            navigate(`/markets/stocks/${encodeURIComponent(stk.symbol)}?exchange=${encodeURIComponent(stk.exchange)}`);
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 text-left"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{stk.symbol}</p>
                            <p className="text-[10px] text-slate-500 truncate max-w-[180px]">{stk.name} · {stk.exchange}</p>
                          </div>
                          <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">
                            {stk.last_value !== null && stk.last_value !== undefined ? fmtCurrencyValue(stk.last_value, stk.currency) : '—'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.crypto.length > 0 && (
                    <div>
                      <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Crypto</p>
                      {searchResults.crypto.slice(0, 4).map((c) => (
                        <button
                          key={`cry-${c.id}`}
                          type="button"
                          onMouseDown={() => {
                            setSearchOpen(false);
                            setSearchTerm('');
                            navigate(`/markets?tab=crypto`);
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 text-left"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{c.symbol}</p>
                            <p className="text-[10px] text-slate-500">{c.name}</p>
                          </div>
                          <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">
                            ₹{fmtMoney(c.current_price)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </form>

        {/* Right: Dark Toggle, Market Status & User Controls */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              data-testid="theme-toggle"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="wt-nav-pill inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-100 dark:bg-[#171A20] hover:bg-slate-200 dark:hover:bg-[#22262E] border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-200 text-xs font-semibold"
            >
              <span className="material-symbols-outlined text-[16px]">
                {theme === 'dark' ? 'light_mode' : 'dark_mode'}
              </span>
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          )}
          <div
            title={marketStatus?.message || 'NSE cash session: 09:15 - 15:30 IST (Mon-Fri)'}
            className={`hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-full border ${
              marketStatus?.is_open
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                marketStatus?.is_open ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
              }`}
            ></span>
            <span className="text-[11px] font-bold uppercase tracking-wider font-mono">
              {marketStatus
                ? marketStatus.is_open
                  ? `NSE OPEN • ${marketStatus.data_status.toUpperCase()}`
                  : 'NSE CLOSED • HIST'
                : 'NSE: 09:15 - 15:30 IST'}
            </span>
          </div>

          {user ? (
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#06825F] dark:bg-[#0A8762] text-white font-black text-xs flex items-center justify-center shadow-xs">
                {user.email.slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden md:flex flex-col">
                <span className="text-xs font-bold text-slate-900 leading-tight">
                  {user.email.split('@')[0]}
                </span>
                <span className="text-[10px] text-emerald-600 font-medium">
                  Practice Account
                </span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sign Out"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors ml-1"
              >
                <span className="material-symbols-outlined text-[18px]">logout</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="wt-nav-pill inline-flex items-center gap-1.5 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-3 sm:px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#056D4F] dark:hover:bg-[#0C9A70] whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[15px] sm:text-[16px]">bolt</span>
              <span>Sign Up</span>
            </button>
          )}
        </div>
      </header>
    </>
  );
};
