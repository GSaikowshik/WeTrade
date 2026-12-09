import React from 'react';
import { Link } from 'react-router-dom';
import { DeveloperCredits } from '../components/DeveloperCredits';
import type { User } from '../types';

interface LegalPageProps {
  doc: 'privacy' | 'terms';
  user?: User | null;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

interface SectionItem {
  number: string;
  title: string;
  body: string[];
}

const PRIVACY_SECTIONS: SectionItem[] = [
  {
    number: '01',
    title: 'Educational Simulation Scope',
    body: [
      'WeTrade is an educational virtual-trading and financial learning simulator. We do not collect bank account numbers, PAN/KYC documents, payment cards, UPI IDs, or real monetary deposits.',
      'All funds (starting virtual balance of ₹10,00,000.00 INR), positions, brokerage calculations, and execution logs are strictly simulated for learning purposes.',
    ],
  },
  {
    number: '02',
    title: 'Information You Provide',
    body: [
      'When you create a practice account, we collect your email address, an optional display name, and your password. Passwords are salted and hashed with bcrypt before storage and are never saved in plain text.',
      'We also store your practice activity inside the application database: simulated NSE and crypto orders, holdings, cash ledger entries, watchlist selections, and any trade journal theses or reflections you write.',
    ],
  },
  {
    number: '03',
    title: 'Browser Storage & Preferences',
    body: [
      'Your browser stores an authentication bearer token (wetrade_token) so you remain signed in across reloads, along with your display theme preference (wetrade_theme for light or dark mode) in localStorage.',
      'We do not sell personal data or run third-party advertising trackers.',
    ],
  },
  {
    number: '04',
    title: 'Public Market Data Feeds',
    body: [
      'Stock and cryptocurrency prices, OHLCV candles, and USD/INR reference rates are fetched server-side from public market data sources (including Yahoo Finance, NSE public APIs, Binance public Spot API, Coinbase Exchange, Kraken, and CoinGecko).',
      'Your personal account identifiers, journal entries, and simulated orders are never transmitted to those external market data providers.',
    ],
  },
  {
    number: '05',
    title: 'Data Retention & Control',
    body: [
      'Your simulated portfolio, order audit trail, and trade journal remain stored so you can review performance over time. You may edit or delete your trade journal entries and watchlist items at any time from the workspace.',
    ],
  },
];

const TERMS_SECTIONS: SectionItem[] = [
  {
    number: '01',
    title: 'Educational Purpose Only — Not a Brokerage',
    body: [
      'WeTrade is a virtual trading simulator built strictly for financial education and practice. It is not a registered stock broker, cryptocurrency exchange, investment advisor, or financial institution under SEBI, NSE, BSE, or any regulatory authority.',
      'No real securities or digital assets are bought, sold, custodied, or transferred through this platform.',
    ],
  },
  {
    number: '02',
    title: 'Virtual Capital & Zero Monetary Value',
    body: [
      'Every account is credited with ₹10,00,000.00 in virtual INR paper funds shared across simulated NSE equity and crypto spot practice trades. Virtual funds carry zero real-world value, cannot be deposited or withdrawn, and cannot create real financial liability.',
      'Simulated profits or win rates do not represent or guarantee future real-market performance.',
    ],
  },
  {
    number: '03',
    title: '7-Day Balance Reset Policy',
    body: [
      'To encourage realistic risk management and thoughtful position sizing, paper-account balance resets back to ₹10,00,000.00 INR are permitted once every 7 days. Open positions are cleared and pending orders are cancelled upon reset.',
    ],
  },
  {
    number: '04',
    title: 'Market Quotes, Delays & FX Conversion',
    body: [
      'Equity and crypto quotes displayed in WeTrade are sourced from public or unofficial market endpoints and may be delayed, rate-limited, cached, or temporarily unavailable. Quotes labelled "demo" or "historical" represent fallback or closed-session data.',
      'Cryptocurrency pairs quoted in USDT are converted into simulated INR using reference USD/INR rates so both terminals settle cleanly against your unified INR practice balance.',
    ],
  },
  {
    number: '05',
    title: 'No Investment Advice & Limitation of Liability',
    body: [
      'Content in WeTrade Academy, charts, analytics, and market strips is provided solely for educational exploration "as is" without warranties of uptime, completeness, or execution parity. Always consult a qualified, regulated financial advisor before trading real capital.',
    ],
  },
];

export const LegalPage: React.FC<LegalPageProps> = ({
  doc,
  user,
  theme = 'light',
  onToggleTheme,
  onOpenAuth,
}) => {
  const isPrivacy = doc === 'privacy';
  const title = isPrivacy ? 'Privacy Policy' : 'Terms & Conditions';
  const subtitle = isPrivacy
    ? 'How WeTrade handles your simulated practice account, local preferences, and public market feeds.'
    : 'Rules, educational disclosures, and virtual trading simulation terms governing WeTrade.';
  const sections = isPrivacy ? PRIVACY_SECTIONS : TERMS_SECTIONS;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090A0B] text-slate-900 dark:text-zinc-100 flex flex-col justify-between transition-colors duration-200">
      <div>
        <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#090A0B]/92 backdrop-blur-xl">
          <nav className="mx-auto flex h-[72px] max-w-5xl items-center justify-between px-4 sm:px-8 gap-3">
            <Link to="/" className="flex items-center gap-2.5 shrink-0">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#06825F] dark:bg-[#0A8762] text-lg font-black text-white shadow-sm">
                W
              </span>
              <span className="font-extrabold tracking-tight text-lg">WeTrade</span>
            </Link>

            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden sm:flex items-center bg-slate-100 p-1 rounded-full border border-slate-200 text-xs">
                <Link
                  to="/privacy"
                  className={`px-3 py-1 rounded-full font-bold transition-all ${
                    isPrivacy ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Privacy Policy
                </Link>
                <Link
                  to="/terms"
                  className={`px-3 py-1 rounded-full font-bold transition-all ${
                    !isPrivacy ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Terms &amp; Conditions
                </Link>
              </div>

              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#171A20] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 transition hover:bg-slate-200 dark:hover:bg-[#22262E]"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {theme === 'dark' ? 'light_mode' : 'dark_mode'}
                  </span>
                  <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
                </button>
              )}

              {user ? (
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-3.5 sm:px-4 py-2 text-xs font-bold text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70] transition whitespace-nowrap"
                >
                  Dashboard →
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenAuth?.('register')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-3.5 sm:px-4 py-2 text-xs font-bold text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70] transition whitespace-nowrap"
                >
                  Sign Up ↗
                </button>
              )}
            </div>
          </nav>
        </header>

        <main className="mx-auto max-w-4xl px-4 sm:px-8 py-8 sm:py-12 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 mb-3"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                <span>Back to Landing Page</span>
              </Link>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
                {title}
              </h1>
              <p className="text-sm text-slate-600 mt-2 max-w-2xl">{subtitle}</p>
            </div>
            <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-mono font-bold text-emerald-700 uppercase">
              Effective Dec 2026
            </span>
          </div>

          <div className="sm:hidden grid grid-cols-2 p-1 bg-slate-100 rounded-2xl border border-slate-200 gap-1 text-xs">
            <Link
              to="/privacy"
              className={`py-2 rounded-xl text-center font-bold transition-all ${
                isPrivacy ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              Privacy Policy
            </Link>
            <Link
              to="/terms"
              className={`py-2 rounded-xl text-center font-bold transition-all ${
                !isPrivacy ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              Terms &amp; Conditions
            </Link>
          </div>

          <div className="space-y-4">
            {sections.map((sec) => (
              <section
                key={sec.number}
                className="bg-white rounded-[24px] border border-slate-200/90 p-5 sm:p-6 shadow-sm space-y-3"
              >
                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-mono font-bold text-emerald-700">
                    {sec.number}
                  </span>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">{sec.title}</h2>
                </div>
                <div className="space-y-2 text-sm text-slate-600 leading-relaxed">
                  {sec.body.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </main>
      </div>

      <footer className="border-t border-slate-200 bg-white py-6 px-4 sm:px-8">
        <div className="mx-auto max-w-5xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-center sm:text-left">
            <span>WeTrade &copy; {new Date().getFullYear()} — Simulated Trading &amp; Financial Education</span>
            <span className="hidden sm:inline text-slate-300">•</span>
            <DeveloperCredits />
          </div>
          <div className="flex items-center gap-5 font-semibold">
            <Link to="/" className="hover:text-emerald-600 transition-colors">
              Home
            </Link>
            <Link to="/privacy" className={isPrivacy ? 'text-emerald-600' : 'hover:text-emerald-600 transition-colors'}>
              Privacy Policy
            </Link>
            <Link to="/terms" className={!isPrivacy ? 'text-emerald-600' : 'hover:text-emerald-600 transition-colors'}>
              Terms &amp; Conditions
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LegalPage;
