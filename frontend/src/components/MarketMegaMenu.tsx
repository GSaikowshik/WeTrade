import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bitcoin,
  BookOpen,
  CandlestickChart,
  Compass,
  Globe2,
  Layers,
  PieChart,
  Scale,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Target,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react';

export type MarketMenuKey = 'indian' | 'us' | 'crypto';

interface MegaMenuItem {
  label: string;
  description: string;
  to?: string;
  comingSoon?: boolean;
  icon: LucideIcon;
}

interface MegaMenuCategory {
  heading: string;
  items: ReadonlyArray<MegaMenuItem>;
}

interface MarketMenuConfig {
  key: MarketMenuKey;
  symbol: string;
  title: string;
  tagline: string;
  accentClass: string;
  ctaLabel: string;
  ctaTo: string;
  spotlightBadge: string;
  spotlightTitle: string;
  spotlightBody: string;
  categories: ReadonlyArray<MegaMenuCategory>;
}

export const marketMenus: Record<MarketMenuKey, MarketMenuConfig> = {
  indian: {
    key: 'indian',
    symbol: '₹',
    title: 'Indian Stocks',
    tagline: 'Explore NSE equities, practise orders, and track your virtual portfolio.',
    accentClass: 'bg-[#D8E7E2] text-[#066D50] dark:bg-emerald-500/15 dark:text-emerald-300',
    ctaLabel: 'Open NSE Markets',
    ctaTo: '/markets',
    spotlightBadge: '₹10,00,000 Virtual Capital',
    spotlightTitle: 'Learn Indian markets with zero real money risk',
    spotlightBody:
      'Place simulated Market and Limit orders on NSE stocks, follow charts, and record every decision in your Trade Journal.',
    categories: [
      {
        heading: 'Explore Indian Markets',
        items: [
          {
            label: 'Market Overview',
            description: 'Browse NSE stocks and live market session status',
            to: '/markets',
            icon: Compass,
          },
          {
            label: 'Stock Discovery',
            description: 'Search and inspect listed Indian equities',
            to: '/markets?search=',
            icon: Search,
          },
          {
            label: 'Market Indices',
            description: 'NIFTY 50, SENSEX & sectoral index tracker',
            to: '/markets/indices',
            icon: BarChart3,
          },
          {
            label: 'Top Gainers and Losers',
            description: 'Daily NSE & BSE top movers screener',
            to: '/markets/movers',
            icon: TrendingUp,
          },
        ],
      },
      {
        heading: 'Learn and Practise',
        items: [
          {
            label: 'Intraday Practice',
            description: 'Dedicated intraday margin simulation',
            comingSoon: true,
            icon: Activity,
          },
          {
            label: 'Delivery Trading Practice',
            description: 'Buy and hold virtual shares in your portfolio',
            to: '/markets',
            icon: Layers,
          },
          {
            label: 'Market Orders',
            description: 'Instant simulated fills at current mark price',
            to: '/markets',
            icon: SlidersHorizontal,
          },
          {
            label: 'Limit Orders',
            description: 'Set your target buy or sell execution price',
            to: '/markets',
            icon: Target,
          },
          {
            label: 'Stop-Loss Practice',
            description: 'Automated SL and SL-M order types',
            comingSoon: true,
            icon: ShieldCheck,
          },
        ],
      },
      {
        heading: 'Trading Tools',
        items: [
          {
            label: 'Stock Watchlist',
            description: 'Star NSE companies you want to monitor',
            to: '/markets',
            icon: Star,
          },
          {
            label: 'Stock Charts',
            description: 'Candlestick and line charts from 1m to 1D',
            to: '/markets?symbol=RELIANCE',
            icon: CandlestickChart,
          },
          {
            label: 'Technical Analysis',
            description: 'Overlay indicators and drawing tools',
            comingSoon: true,
            icon: Activity,
          },
          {
            label: 'Trade Journal',
            description: 'Record thesis, planned stop, and lessons',
            to: '/journal',
            icon: BookOpen,
          },
          {
            label: 'Portfolio Tracking',
            description: 'Track holdings, cost basis, and P&L',
            to: '/portfolio',
            icon: PieChart,
          },
        ],
      },
      {
        heading: 'Beginner Learning',
        items: [
          {
            label: 'How Stock Trading Works',
            description: 'Order execution and market mechanics guide',
            to: '/learn',
            icon: BookOpen,
          },
          {
            label: 'Understanding Stock Prices',
            description: 'Bid, ask, spread, and liquidity explained',
            to: '/learn',
            icon: Scale,
          },
          {
            label: 'Risk Management',
            description: 'Brokerage, slippage, and capital discipline',
            to: '/learn',
            icon: ShieldCheck,
          },
          {
            label: 'Position Sizing',
            description: 'Interactive risk-per-trade sizing helper',
            comingSoon: true,
            icon: SlidersHorizontal,
          },
        ],
      },
    ],
  },
  us: {
    key: 'us',
    symbol: '$',
    title: 'US Stocks',
    tagline: 'Understand global companies while live virtual practice runs on NSE & Crypto.',
    accentClass: 'bg-[#DCE6F2] text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
    ctaLabel: 'Explore WeTrade Academy',
    ctaTo: '/learn',
    spotlightBadge: 'Planned Market Expansion',
    spotlightTitle: 'Global equities roadmap',
    spotlightBody:
      'US stock cards on the landing page are illustrative examples. Live virtual orders and charts currently support NSE equities and Binance spot crypto.',
    categories: [
      {
        heading: 'Explore US Markets',
        items: [
          {
            label: 'Explore US Stocks',
            description: 'NASDAQ & NYSE company directory',
            to: '/markets/us',
            icon: Globe2,
          },
          {
            label: 'US Market Overview',
            description: 'US session hours and index pulse',
            to: '/markets/us',
            icon: BarChart3,
          },
          {
            label: 'US Stock Watchlist',
            description: 'Save global tickers to follow',
            to: '/watchlist',
            icon: Star,
          },
          {
            label: 'Stock Charts',
            description: 'Practise reading candle charts on NSE today',
            to: '/markets',
            icon: CandlestickChart,
          },
        ],
      },
      {
        heading: 'Practice & Beginner Tools',
        items: [
          {
            label: 'Virtual Buy and Sell Practice',
            description: 'Practise order flow today with ₹10,00,000 virtual cash',
            to: '/dashboard',
            icon: SlidersHorizontal,
          },
          {
            label: 'Portfolio Tracking',
            description: 'Review open positions, cost basis, and P&L',
            to: '/portfolio',
            icon: PieChart,
          },
          {
            label: 'Beginner Learning Resources',
            description: 'Master market orders, spreads, and fees',
            to: '/learn',
            icon: BookOpen,
          },
        ],
      },
    ],
  },
  crypto: {
    key: 'crypto',
    symbol: '₿',
    title: 'Crypto',
    tagline: 'Follow live Binance spot prices and practise 24/7 fractional crypto orders in INR.',
    accentClass: 'bg-[#E4E0F2] text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
    ctaLabel: 'Open Crypto Terminal',
    ctaTo: '/markets?tab=crypto',
    spotlightBadge: 'Live Binance Spot Feed',
    spotlightTitle: '24/7 simulated crypto desk',
    spotlightBody:
      'View live Binance spot pairs and practise fractional BTC, ETH, and SOL trades using your unified ₹10,00,000 virtual wallet.',
    categories: [
      {
        heading: 'Explore Crypto Markets',
        items: [
          {
            label: 'Explore Cryptocurrencies',
            description: 'Live Binance spot pairs settled in virtual INR',
            to: '/markets?tab=crypto',
            icon: Bitcoin,
          },
          {
            label: 'Crypto Market Overview',
            description: '24/7 digital asset prices and bid-ask spreads',
            to: '/markets?tab=crypto',
            icon: Compass,
          },
          {
            label: 'Bitcoin and Ethereum',
            description: 'Track live BTC-USDT and ETH-USDT spot quotes',
            to: '/markets?tab=crypto',
            icon: TrendingUp,
          },
          {
            label: 'Crypto Watchlist',
            description: 'Star crypto pairs to monitor in Markets',
            to: '/markets?tab=crypto',
            icon: Star,
          },
        ],
      },
      {
        heading: 'Charts, Trading & Risk',
        items: [
          {
            label: 'Crypto Charts',
            description: '1m to 1d candlestick and line charts',
            to: '/markets?tab=crypto',
            icon: CandlestickChart,
          },
          {
            label: 'Virtual Crypto Trading',
            description: 'Practise fractional orders with zero real risk',
            to: '/markets?tab=crypto',
            icon: SlidersHorizontal,
          },
          {
            label: 'Risk Management Learning',
            description: 'Understand volatility, fees, and discipline',
            to: '/learn',
            icon: ShieldCheck,
          },
        ],
      },
    ],
  },
};

interface MarketMegaMenuProps {
  marketKey: MarketMenuKey;
  onClose: () => void;
}

export const MarketMegaMenu: React.FC<MarketMegaMenuProps> = ({ marketKey, onClose }) => {
  const menu = marketMenus[marketKey];
  const isFourColumn = menu.categories.length === 4;

  return (
    <div
      id={`market-mega-menu-${marketKey}`}
      role="region"
      aria-label={`${menu.title} menu`}
      className="wt-panel-switch mt-5 rounded-[28px] bg-[#F2F5F9] dark:bg-[#111317] dark:border dark:border-white/[0.08] p-5 shadow-[0_22px_54px_-18px_rgba(15,23,42,0.16)] dark:shadow-[0_24px_56px_-20px_rgba(0,0,0,0.85)] sm:p-7 lg:p-8"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
        <div className="flex items-center gap-3.5">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-lg font-bold ${menu.accentClass}`}
          >
            {menu.symbol}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-zinc-100">
                {menu.title}
              </h3>
              <span className="rounded-full bg-[#DCE6E2] dark:bg-emerald-500/10 dark:border dark:border-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#056D4F] dark:text-emerald-300">
                {menu.spotlightBadge}
              </span>
            </div>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
              {menu.tagline}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${menu.title} menu`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#E3E8F0] dark:bg-[#181B21] dark:border dark:border-white/[0.08] text-slate-600 dark:text-zinc-300 transition hover:bg-[#D6DDE8] dark:hover:bg-[#22262E] hover:text-slate-900 dark:hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Category Columns + Spotlight */}
      <div
        className={`grid gap-6 ${
          isFourColumn
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-[1fr_1fr_0.92fr]'
        }`}
      >
        {menu.categories.map((category) => (
          <div key={category.heading} className="space-y-2.5">
            <h4 className="px-2.5 text-xs font-bold uppercase tracking-[0.14em] text-[#056D4F] dark:text-emerald-400">
              {category.heading}
            </h4>
            <ul className="space-y-1">
              {category.items.map((item) => {
                const Icon = item.icon;
                if (item.comingSoon || !item.to) {
                  return (
                    <li key={item.label}>
                      <div
                        aria-disabled="true"
                        className="flex items-start gap-3 rounded-2xl px-2.5 py-2.5 opacity-75"
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E5EAF1] dark:bg-[#181B21] dark:border dark:border-white/[0.06] text-slate-500 dark:text-zinc-400">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-700 dark:text-zinc-300">
                              {item.label}
                            </span>
                            <span className="rounded-full bg-[#DCE2EA] dark:bg-[#1C1F26] dark:border dark:border-white/[0.06] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                              Future feature
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-zinc-500">
                            {item.description}
                          </p>
                        </div>
                      </div>
                    </li>
                  );
                }

                return (
                  <li key={item.label}>
                    <Link
                      to={item.to}
                      onClick={onClose}
                      className="group/item flex items-start gap-3 rounded-2xl px-2.5 py-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5EAF1] dark:hover:bg-[#181B21]"
                    >
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#DCE7E3] dark:bg-emerald-500/10 dark:border dark:border-emerald-500/20 text-[#06825F] dark:text-emerald-400 transition-transform duration-200 group-hover/item:scale-105">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 group-hover/item:text-[#056D4F] dark:group-hover/item:text-emerald-300">
                            {item.label}
                          </span>
                          <ArrowRight
                            className="h-3.5 w-3.5 shrink-0 text-[#06825F] dark:text-emerald-400 opacity-0 -translate-x-1 transition-all duration-200 group-hover/item:opacity-100 group-hover/item:translate-x-0"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-0.5 text-xs leading-5 text-slate-600 dark:text-zinc-400">
                          {item.description}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {/* Right Spotlight Panel for 2-category menus */}
        {!isFourColumn && (
          <div className="flex flex-col justify-between rounded-2xl bg-[#E5EAF1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-5 sm:p-6">
            <div>
              <span className="inline-block rounded-full bg-[#DCE6E2] dark:bg-emerald-500/10 dark:border dark:border-emerald-500/20 px-3 py-1 text-[11px] font-bold text-[#056D4F] dark:text-emerald-300">
                {menu.spotlightBadge}
              </span>
              <h4 className="mt-4 text-lg font-bold text-slate-900 dark:text-zinc-100">
                {menu.spotlightTitle}
              </h4>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-zinc-400">
                {menu.spotlightBody}
              </p>
            </div>

            <Link
              to={menu.ctaTo}
              onClick={onClose}
              className="wt-nav-pill mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-5 py-3 text-sm font-bold text-[#F8FAFC] dark:text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70]"
            >
              {menu.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>

      {/* Bottom Beginner Practice Bar for 4-column Indian Stocks menu */}
      {isFourColumn && (
        <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl bg-[#E5EAF1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              {menu.spotlightTitle}
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
              {menu.spotlightBody}
            </p>
          </div>
          <Link
            to={menu.ctaTo}
            onClick={onClose}
            className="wt-nav-pill shrink-0 inline-flex items-center gap-2 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-5 py-2.5 text-sm font-bold text-[#F8FAFC] dark:text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70]"
          >
            {menu.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
};
