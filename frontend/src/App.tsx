import React, { useState, useEffect } from 'react';
import {
  BrowserRouter,
  Link,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from 'react-router-dom';

import { Analytics } from '@vercel/analytics/react';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { DeveloperCredits } from './components/DeveloperCredits';

import LandingPage from './pages/LandingPage';
import { LegalPage } from './pages/LegalPage';
import { Dashboard } from './pages/Dashboard';
import { Markets } from './pages/Markets';
import { MarketsExplorerPage } from './pages/MarketsExplorerPage';
import { IndexDetailPage } from './pages/IndexDetailPage';
import { StockDetailPage } from './pages/StockDetailPage';
import { WatchlistPage } from './pages/WatchlistPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { OrdersHistoryPage } from './pages/OrdersHistoryPage';
import { TradeJournalPage } from './pages/TradeJournalPage';
import { LearnPage } from './pages/LearnPage';

import { User, PortfolioSummary, Asset } from './types';
import { api } from './api/client';

const AppContent: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const isLandingPage =
    location.pathname === '/' ||
    location.pathname === '/privacy' ||
    location.pathname === '/terms';

  const [user, setUser] = useState<User | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioSummary | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('wetrade_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
        return 'dark';
      }
      if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore storage access issues
    }
    return 'light';
  });

  useEffect(() => {
    try {
      document.documentElement.classList.toggle('dark', theme === 'dark');
      localStorage.setItem('wetrade_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'wetrade_theme' && (event.newValue === 'dark' || event.newValue === 'light')) {
        setTheme(event.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleOpenAuth = (mode: 'login' | 'register' = 'login') => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  };

  const handleAuthSuccess = async () => {
    try {
      const me = await api.getMe();
      setUser(me);
      try {
        const p = await api.getPortfolio();
        setPortfolio(p);
      } catch {
        // ignore initial portfolio fetch warning
      }
    } catch (err) {
      console.error('Failed to load user profile after auth', err);
    }

    setShowAuthModal(false);

    if (location.pathname === '/') {
      navigate('/dashboard');
    }
  };

  useEffect(() => {
    const bootstrap = async () => {
      // 1. Check existing authenticated session
      if (api.getToken()) {
        try {
          const me = await api.getMe();
          setUser(me);

          try {
            const p = await api.getPortfolio();
            setPortfolio(p);
          } catch (pErr) {
            console.warn('Portfolio not yet initialized or temporarily unavailable', pErr);
          }
        } catch (authErr) {
          console.warn('Stored session expired or invalid, resetting token', authErr);
          api.logout();
          setUser(null);
          setPortfolio(null);
        }
      }

      // 2. Fetch market assets independently (NSE + Crypto for Journal/Portfolio lookups)
      try {
        const assetList = await api.getAssets(undefined, 'all');
        setAssets(assetList);
      } catch (err) {
        console.error('Failed to bootstrap asset quotes', err);
      }
    };

    bootstrap();
  }, []);

  const refreshPortfolio = async () => {
    if (api.getToken()) {
      try {
        const p = await api.getPortfolio();
        setPortfolio(p);
      } catch (err) {
        console.error('Failed to refresh portfolio', err);
      }
    }
  };

  const handleLogout = () => {
    api.logout();
    setUser(null);
    setPortfolio(null);
  };

  const handleResetSimulation = async () => {
    if (!user) {
      handleOpenAuth('register');
      return;
    }
    if (portfolio && portfolio.can_reset === false && portfolio.next_reset_at) {
      const nextDate = new Date(portfolio.next_reset_at).toLocaleString('en-IN');
      window.alert(`You can only reset your paper account once every 7 days. Next reset available after ${nextDate}.`);
      return;
    }
    if (!window.confirm('Reset your unified ₹10,00,000.00 INR paper account? Open NSE & Crypto positions and pending orders will be cleared. You can only reset once every 7 days.')) {
      return;
    }
    try {
      const resetSummary = await api.resetPortfolio();
      setPortfolio(resetSummary);
    } catch (err: any) {
      window.alert(err?.message || 'Failed to reset paper portfolio.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090A0B] text-slate-900 dark:text-zinc-100 font-sans antialiased flex flex-col selection:bg-[#0A8762] selection:text-white transition-colors duration-200">
      {/* Dashboard navigation only */}
      {!isLandingPage && (
        <Navbar
          user={user}
          portfolio={portfolio}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onLogout={handleLogout}
          onOpenAuth={(mode) => handleOpenAuth(mode || 'register')}
          onResetSimulation={handleResetSimulation}
        />
      )}

      <div
        className={
          isLandingPage
            ? 'flex-1 overflow-x-hidden'
            : 'md:pl-64 pt-[76px] flex-1 flex flex-col justify-between overflow-x-hidden'
        }
      >
        <main
          className={
            isLandingPage
              ? ''
              : 'flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8'
          }
        >
          <Routes>
            {/* Public landing page */}
            <Route
              path="/"
              element={
                <LandingPage
                  user={user}
                  theme={theme}
                  onToggleTheme={handleToggleTheme}
                  onOpenAuth={handleOpenAuth}
                />
              }
            />

            {/* Existing trading dashboard */}
            <Route
              path="/dashboard"
              element={
                <Dashboard
                  user={user}
                  portfolio={portfolio}
                  initialAssets={assets}
                  onRefreshPortfolio={refreshPortfolio}
                  onOpenAuth={() => handleOpenAuth('login')}
                />
              }
            />

            {/* Existing trading features */}
            <Route
              path="/markets"
              element={
                <Markets
                  user={user}
                  portfolio={portfolio}
                  initialAssets={assets}
                  onRefreshPortfolio={refreshPortfolio}
                />
              }
            />

            {/* Global Markets Explorer & Detail Pages */}
            <Route path="/markets/overview" element={<MarketsExplorerPage section="overview" />} />
            <Route path="/markets/india" element={<MarketsExplorerPage section="india" />} />
            <Route path="/markets/us" element={<MarketsExplorerPage section="us" />} />
            <Route path="/markets/global" element={<MarketsExplorerPage section="global" />} />
            <Route path="/markets/indices" element={<MarketsExplorerPage section="indices" />} />
            <Route
              path="/markets/indices/:symbol"
              element={<IndexDetailPage user={user} onOpenAuth={handleOpenAuth} />}
            />
            <Route path="/markets/stocks" element={<MarketsExplorerPage section="stocks" />} />
            <Route
              path="/markets/stocks/:symbol"
              element={
                <StockDetailPage
                  user={user}
                  portfolio={portfolio}
                  assets={assets}
                  onRefreshPortfolio={refreshPortfolio}
                  onOpenAuth={handleOpenAuth}
                />
              }
            />
            <Route path="/markets/sectors" element={<MarketsExplorerPage section="sectors" />} />
            <Route path="/markets/movers" element={<MarketsExplorerPage section="movers" />} />
            <Route
              path="/watchlist"
              element={<WatchlistPage user={user} onOpenAuth={handleOpenAuth} />}
            />

            <Route
              path="/portfolio"
              element={
                <PortfolioPage
                  portfolio={portfolio}
                  assets={assets}
                  onRefreshPortfolio={refreshPortfolio}
                  onResetSimulation={handleResetSimulation}
                />
              }
            />

            <Route
              path="/orders"
              element={<OrdersHistoryPage user={user} />}
            />

            <Route
              path="/journal"
              element={<TradeJournalPage assets={assets} user={user} />}
            />

            <Route
              path="/learn"
              element={<LearnPage />}
            />

            <Route
              path="/privacy"
              element={
                <LegalPage
                  doc="privacy"
                  user={user}
                  theme={theme}
                  onToggleTheme={handleToggleTheme}
                  onOpenAuth={handleOpenAuth}
                />
              }
            />

            <Route
              path="/terms"
              element={
                <LegalPage
                  doc="terms"
                  user={user}
                  theme={theme}
                  onToggleTheme={handleToggleTheme}
                  onOpenAuth={handleOpenAuth}
                />
              }
            />

            <Route
              path="*"
              element={<Navigate to="/dashboard" replace />}
            />
          </Routes>
        </main>

        {/* Existing dashboard footer only */}
        {!isLandingPage && (
          <footer className="border-t border-slate-200/80 dark:border-white/10 py-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-dark-surface mt-12">
            <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-1">
              <p className="font-semibold text-slate-700">
                WeTrade &copy; {new Date().getFullYear()} — Virtual Trading &amp; Financial Learning Platform.
              </p>
              <p className="text-[11px] text-slate-400">
                Simulated virtual capital only. Trading activity and balances are educational and do not represent actual investments. No monetary deposit or investment risk.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1 text-[11px] font-semibold">
                <Link to="/privacy" className="text-slate-500 hover:text-emerald-600 transition-colors">
                  Privacy Policy
                </Link>
                <span className="text-slate-300">•</span>
                <Link to="/terms" className="text-slate-500 hover:text-emerald-600 transition-colors">
                  Terms &amp; Conditions
                </Link>
                <span className="text-slate-300">•</span>
                <DeveloperCredits className="text-[11px] font-normal" />
              </div>
            </div>
          </footer>
        )}
      </div>

      {showAuthModal && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setShowAuthModal(false)}
          onSuccess={handleAuthSuccess}
        />
      )}

      <Analytics />
    </div>
  );
};

export const App: React.FC = () => (
  <BrowserRouter
    future={{
      v7_startTransition: true,
      v7_relativeSplatPath: true,
    }}
  >
    <AppContent />
  </BrowserRouter>
);