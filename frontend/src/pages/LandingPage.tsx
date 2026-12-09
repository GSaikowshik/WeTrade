import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Minus,
  Plus,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { DeveloperCredits } from '../components/DeveloperCredits';
import type { User } from '../types';
import { MarketMegaMenu, type MarketMenuKey } from '../components/MarketMegaMenu';
import { MarketTickerBar } from '../components/MarketTickerBar';

interface LandingPageProps {
  user?: User | null;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

type NavSectionId = 'markets' | 'how-it-works' | 'why-wetrade';
type HeroTimeframe = '1W' | '1M' | '6M' | 'ALL';

const navLinks: ReadonlyArray<{ id: NavSectionId; label: string }> = [
  { id: 'markets', label: 'Markets' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'why-wetrade', label: 'Why WeTrade' },
];

const heroViews: Record<
  HeroTimeframe,
  {
    balance: string;
    delta: string;
    linePath: string;
    areaPath: string;
    endY: number;
    milestones: ReadonlyArray<{ label: string; x: number; y: number; note: string }>;
  }
> = {
  '1W': {
    balance: '₹10,08,400',
    delta: '+₹8,400 (+0.84%)',
    linePath:
      'M0 118 C48 114, 88 104, 146 98 C204 92, 242 100, 294 84 C346 68, 396 64, 440 52',
    areaPath:
      'M0 118 C48 114, 88 104, 146 98 C204 92, 242 100, 294 84 C346 68, 396 64, 440 52 L440 150 L0 150 Z',
    endY: 52,
    milestones: [
      { label: 'Start', x: 14, y: 117, note: 'Opened ₹10,00,000 virtual wallet' },
      { label: 'Learn', x: 146, y: 98, note: 'Placed first limit order on NSE' },
      { label: 'Practise', x: 294, y: 84, note: 'Sized risk to 3% per position' },
      { label: 'Improve', x: 426, y: 55, note: 'Reviewed entry notes in journal' },
    ],
  },
  '1M': {
    balance: '₹10,24,850',
    delta: '+₹24,850 (+2.49%)',
    linePath:
      'M0 114 C46 110, 96 122, 146 92 C198 62, 244 86, 294 64 C344 42, 394 52, 440 28',
    areaPath:
      'M0 114 C46 110, 96 122, 146 92 C198 62, 244 86, 294 64 C344 42, 394 52, 440 28 L440 150 L0 150 Z',
    endY: 28,
    milestones: [
      { label: 'Start', x: 14, y: 113, note: 'Baseline ₹10,00,000 paper balance' },
      { label: 'Learn', x: 146, y: 92, note: 'Practised stop-loss placement' },
      { label: 'Practise', x: 294, y: 64, note: 'Balanced cash & equity allocation' },
      { label: 'Improve', x: 426, y: 31, note: 'Steady compounding in practice' },
    ],
  },
  '6M': {
    balance: '₹10,68,200',
    delta: '+₹68,200 (+6.82%)',
    linePath:
      'M0 124 C50 112, 92 94, 146 86 C198 78, 242 94, 294 58 C346 28, 392 38, 440 20',
    areaPath:
      'M0 124 C50 112, 92 94, 146 86 C198 78, 242 94, 294 58 C346 28, 392 38, 440 20 L440 150 L0 150 Z',
    endY: 20,
    milestones: [
      { label: 'Start', x: 14, y: 121, note: 'Started with zero real risk' },
      { label: 'Learn', x: 146, y: 86, note: 'Explored NSE + Crypto pairs' },
      { label: 'Practise', x: 294, y: 58, note: 'Held winners with patience' },
      { label: 'Improve', x: 426, y: 23, note: 'Consistent journal review habit' },
    ],
  },
  ALL: {
    balance: '₹11,42,500',
    delta: '+₹1,42,500 (+14.25%)',
    linePath:
      'M0 128 C48 118, 96 106, 146 88 C196 70, 244 76, 294 50 C346 26, 392 30, 440 14',
    areaPath:
      'M0 128 C48 118, 96 106, 146 88 C196 70, 244 76, 294 50 C346 26, 392 30, 440 14 L440 150 L0 150 Z',
    endY: 14,
    milestones: [
      { label: 'Start', x: 14, y: 125, note: 'Day 1 virtual account setup' },
      { label: 'Learn', x: 146, y: 88, note: 'Tested market & limit entries' },
      { label: 'Practise', x: 294, y: 50, note: 'Refined sizing across markets' },
      { label: 'Improve', x: 426, y: 17, note: 'Built repeatable trading rules' },
    ],
  },
};

const markets = [
  {
    key: 'indian' as const,
    number: '01',
    name: 'Indian Stocks',
    subtitle: 'START CLOSE TO HOME',
    description:
      'Follow NSE companies you already know, see how prices move on earnings, and practise with virtual rupees.',
    tags: ['NSE', 'BSE', 'NIFTY 50'],
    symbol: '₹',
    accent: 'emerald',
    examples: [
      { name: 'RELIANCE', code: 'RE', exchange: 'NSE', price: '₹1,250.00', change: '+1.82%', up: true },
      { name: 'TCS', code: 'TC', exchange: 'NSE', price: '₹3,420.00', change: '+0.94%', up: true },
      { name: 'INFY', code: 'IN', exchange: 'NSE', price: '₹1,480.00', change: '-0.36%', up: false },
    ],
  },
  {
    key: 'us' as const,
    number: '02',
    name: 'US Stocks',
    subtitle: 'THINK BEYOND BORDERS',
    description:
      'Explore global technology and consumer leaders to understand how international market cycles behave.',
    tags: ['NASDAQ', 'NYSE', 'GLOBAL'],
    symbol: '$',
    accent: 'sky',
    examples: [
      { name: 'AAPL', code: 'AA', exchange: 'NASDAQ', price: '$225.00', change: '+1.24%', up: true },
      { name: 'NVDA', code: 'NV', exchange: 'NASDAQ', price: '$142.00', change: '+2.18%', up: true },
      { name: 'TSLA', code: 'TS', exchange: 'NASDAQ', price: '$330.00', change: '-0.71%', up: false },
    ],
  },
  {
    key: 'crypto' as const,
    number: '03',
    name: 'Crypto',
    subtitle: 'EXPLORE DIGITAL ASSETS',
    description:
      'Observe 24/7 spot swings and practise position sizing calmly without putting real savings at risk.',
    tags: ['BTC', 'ETH', 'SPOT'],
    symbol: '₿',
    accent: 'violet',
    examples: [
      { name: 'BTC', code: 'BT', exchange: 'SPOT', price: '$67,200', change: '+2.42%', up: true },
      { name: 'ETH', code: 'ET', exchange: 'SPOT', price: '$2,540', change: '+1.16%', up: true },
      { name: 'SOL', code: 'SO', exchange: 'SPOT', price: '$148.00', change: '-0.82%', up: false },
    ],
  },
] as const;

const practiceStages = [
  {
    id: 'order',
    tabLabel: 'Place Order',
    stepLabel: '01 · Test your plan',
    title: 'Place a Market or Limit order before risking real savings',
    description:
      'Pick a stock or crypto pair, adjust share quantity, and inspect simulated brokerage and cash impact up front.',
    icon: SlidersHorizontal,
  },
  {
    id: 'portfolio',
    tabLabel: 'Track P&L',
    stepLabel: '02 · Watch it play out',
    title: 'See how entries, exits, and position size move your portfolio',
    description:
      'Hold through calm days and red days with your ₹10,00,000 virtual balance. Learn how sizing affects emotion.',
    icon: TrendingUp,
  },
  {
    id: 'journal',
    tabLabel: 'Journal Trade',
    stepLabel: '03 · Keep what works',
    title: 'Note why you entered so every trade teaches you something',
    description:
      'Record your setup and mindset in the Trade Journal. Over time you spot patterns and replace impulse with discipline.',
    icon: BookOpen,
  },
] as const;

const sampleHoldings = [
  {
    symbol: 'RELIANCE',
    shares: 10,
    avgPrice: '₹1,250.00',
    ltp: '₹1,312.00',
    pnl: '+₹620.00',
    pct: '+4.96%',
    allocation: '27%',
  },
  {
    symbol: 'TCS',
    shares: 10,
    avgPrice: '₹3,420.00',
    ltp: '₹3,502.00',
    pnl: '+₹820.00',
    pct: '+2.40%',
    allocation: '73%',
  },
] as const;

const Sparkline: React.FC<{ down?: boolean }> = ({ down }) => {
  const gradId = useId();
  const strokeColor = down ? '#D95353' : '#06825F';
  const linePath = down
    ? 'M2 7 C14 11, 20 6, 32 16 C42 22, 50 13, 64 21 C74 26, 86 22, 98 27'
    : 'M2 27 C14 22, 22 25, 34 15 C44 8, 52 17, 66 10 C76 5, 88 9, 98 5';
  const areaPath = `${linePath} L98 34 L2 34 Z`;

  return (
    <svg
      viewBox="0 0 100 34"
      className="h-9 w-24 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        stroke={strokeColor}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="98" cy={down ? 27 : 5} r="2.4" fill={strokeColor} />
    </svg>
  );
};

const LandingPage: React.FC<LandingPageProps> = ({
  user,
  theme = 'light',
  onToggleTheme,
  onOpenAuth,
}) => {
  const [heroTimeframe, setHeroTimeframe] = useState<HeroTimeframe>('1M');
  const [activeMilestone, setActiveMilestone] = useState<number>(3);
  const [activeMegaMenu, setActiveMegaMenu] = useState<MarketMenuKey | null>(null);
  const [activeStageIndex, setActiveStageIndex] = useState<number>(0);
  const [orderSide, setOrderSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'Market' | 'Limit'>('Limit');
  const [orderQty, setOrderQty] = useState<number>(10);
  const [selectedHoldingIndex, setSelectedHoldingIndex] = useState<number>(0);
  const [journalChecks, setJournalChecks] = useState<Record<string, boolean>>({
    pullback: true,
    sizing: true,
    stop: false,
  });
  const [activeNav, setActiveNav] = useState<NavSectionId | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const marketsContainerRef = useRef<HTMLDivElement | null>(null);
  const landingRootRef = useRef<HTMLDivElement | null>(null);

  const heroView = heroViews[heroTimeframe];
  const currentMilestone = heroView.milestones[activeMilestone] ?? heroView.milestones[3];
  const activeStage = practiceStages[activeStageIndex];

  const unitPrice = 1250;
  const orderValue = orderQty * unitPrice;
  const simFee = Number((orderValue * 0.0003).toFixed(2));
  const remainingVirtualCash = Math.max(0, 1000000 - orderValue - simFee);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 14);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;

    const sectionIds: NavSectionId[] = ['markets', 'why-wetrade', 'how-it-works'];
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          setActiveNav(visible[0].target.id as NavSectionId);
        }
      },
      { rootMargin: '-28% 0px -48% 0px', threshold: [0.1, 0.35] }
    );

    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const root = landingRootRef.current;
    if (!root) return;

    const revealElements = Array.from(root.querySelectorAll<HTMLElement>('.wt-reveal'));
    if (revealElements.length === 0) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (typeof IntersectionObserver === 'undefined' || prefersReducedMotion) {
      revealElements.forEach((el) => {
        el.dataset.revealed = 'true';
      });
      return;
    }

    const viewportLimit = window.innerHeight * 0.94;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight) {
            const target = entry.target as HTMLElement;
            target.dataset.revealed = 'true';
            observer.unobserve(target);
          }
        });
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.08 }
    );

    revealElements.forEach((el) => {
      if (el.getBoundingClientRect().top <= viewportLimit) {
        el.dataset.revealed = 'true';
      } else {
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!activeMegaMenu) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveMegaMenu(null);
      }
    };
    const handleClickOutside = (event: MouseEvent) => {
      if (
        marketsContainerRef.current &&
        !marketsContainerRef.current.contains(event.target as Node)
      ) {
        setActiveMegaMenu(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [activeMegaMenu]);

  const toggleMarketMenu = (key: MarketMenuKey) => {
    setActiveMegaMenu((prev) => (prev === key ? null : key));
  };

  const formatInr = (value: number) =>
    new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);

  return (
    <div
      ref={landingRootRef}
      className="relative min-h-screen overflow-hidden bg-[#E7ECF2] dark:bg-[#090A0B] text-slate-900 dark:text-zinc-100 transition-colors duration-200"
    >
      {/* Light mode subtle backdrop; dark mode crisp architectural hairline grid without glowing AI blobs */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden dark:hidden">
        <div className="absolute -top-36 left-1/2 h-[540px] w-[1120px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(6,130,95,0.075),transparent_68%)]" />
        <div className="absolute top-[38%] -left-36 h-[480px] w-[720px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(14,116,144,0.045),transparent_70%)]" />
        <div className="absolute bottom-16 left-1/2 h-[440px] w-[960px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(6,130,95,0.065),transparent_68%)]" />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden dark:block [background-image:linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] [background-size:64px_64px] [mask-image:radial-gradient(ellipse_85%_55%_at_50%_0%,#000_55%,transparent_100%)]"
      />

      {/* Sticky Header with hairline separator in dark mode */}
      <header
        className={`sticky top-0 z-50 transition-all duration-300 ${
          isScrolled
            ? 'bg-[#E7ECF2]/90 dark:bg-[#090A0B]/92 backdrop-blur-lg shadow-[0_10px_30px_-14px_rgba(15,23,42,0.10)] dark:shadow-none dark:border-b dark:border-white/[0.08]'
            : 'bg-[#E7ECF2]/75 dark:bg-[#090A0B]/80 backdrop-blur-md dark:border-b dark:border-white/[0.05]'
        }`}
      >
        <nav
          aria-label="Primary navigation"
          className="mx-auto flex h-[70px] sm:h-[74px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-8"
        >
          <Link
            to="/"
            onClick={() => setActiveNav(null)}
            className="wt-nav-pill group flex items-center gap-2.5 rounded-2xl px-1.5 py-1"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#06825F] dark:bg-[#0A8762] text-xl font-black text-[#F8FAFC] dark:text-white shadow-sm transition-transform duration-300 group-hover:rotate-[-3deg]">
              W
            </span>
            <span>
              <span className="block text-xl font-extrabold tracking-tight text-slate-900 dark:text-zinc-100">
                WeTrade
              </span>
              <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-[#056D4F] dark:text-emerald-400">
                Learn by doing
              </span>
            </span>
          </Link>

          <div className="hidden items-center gap-2 md:flex">
            {navLinks.map((item) => {
              const isActive = activeNav === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  data-active={isActive ? 'true' : 'false'}
                  onClick={() => setActiveNav(item.id)}
                  className={`wt-nav-link rounded-full px-4 py-2 text-sm font-medium ${
                    isActive
                      ? 'bg-[#DCE3EC]/85 dark:bg-[#181B20] dark:border dark:border-white/[0.08] text-[#056D4F] dark:text-white font-semibold'
                      : 'text-slate-600 dark:text-zinc-400 hover:bg-[#DCE3EC]/70 dark:hover:bg-[#15181D] hover:text-[#06825F] dark:hover:text-zinc-100'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="wt-nav-underline" aria-hidden="true" />
                </a>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                data-testid="landing-theme-toggle"
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="wt-nav-pill inline-flex items-center gap-1.5 rounded-full bg-[#DCE2EA] dark:bg-[#15181D] dark:border dark:border-white/[0.08] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-[#D2D9E3] dark:hover:bg-[#1E2229] dark:hover:border-white/[0.15]"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {theme === 'dark' ? 'light_mode' : 'dark_mode'}
                </span>
                <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
              </button>
            )}

            {user ? (
              <>
                <span className="hidden items-center gap-2 rounded-full bg-[#DCE2EA] dark:bg-[#15181D] dark:border dark:border-white/[0.08] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-zinc-200 sm:inline-flex">
                  <span className="h-2 w-2 rounded-full bg-[#06825F] dark:bg-emerald-400" />
                  {user.email}
                </span>
                <Link
                  to="/dashboard"
                  className="wt-nav-pill inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-[#F8FAFC] dark:text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70] whitespace-nowrap"
                >
                  Dashboard <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuth?.('login')}
                  className="wt-nav-link rounded-full px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-[#DCE2EA] dark:hover:bg-[#15181D] dark:hover:text-white whitespace-nowrap"
                >
                  Sign In
                  <span className="wt-nav-underline" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth?.('register')}
                  className="wt-nav-pill inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-[#F8FAFC] dark:text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70] whitespace-nowrap"
                >
                  Sign Up <span aria-hidden="true">↗</span>
                </button>
              </>
            )}
          </div>
        </nav>
      </header>

      <MarketTickerBar />

      <main className="relative z-10">
        {/* 1. Hero — tight, balanced, and interactive above the fold */}
        <section className="mx-auto max-w-7xl px-4 pb-10 pt-8 sm:px-8 sm:pb-12 sm:pt-12 lg:pb-14 lg:pt-12">
          <div className="grid items-center gap-10 lg:grid-cols-[1.02fr_0.98fr] lg:gap-12">
            <div className="wt-animate-fade-up max-w-2xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-[#D8E5E1] dark:bg-[#14171C] dark:border dark:border-white/[0.08] px-3.5 py-1.5 text-xs font-bold tracking-wide text-[#065F46] dark:text-zinc-300">
                <span className="h-2 w-2 rounded-full bg-[#06825F] dark:bg-emerald-400" />
                YOUR FIRST STEP INTO THE MARKETS
              </div>

              <h1 className="text-4xl font-semibold leading-[1.06] tracking-[-0.035em] text-slate-900 dark:text-zinc-100 sm:text-5xl lg:text-[62px]">
                The market is your classroom.
                <span className="mt-1.5 block text-[#06825F] dark:text-emerald-400">
                  Your money stays yours.
                </span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-zinc-400 sm:text-lg">
                Learn to trade Indian stocks first, explore US markets next,
                and follow crypto — all in one calm workspace with ₹10,00,000
                in virtual capital instead of real financial risk.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                {user ? (
                  <Link
                    to="/dashboard"
                    className="wt-nav-pill group inline-flex min-h-[50px] items-center justify-center gap-2.5 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-7 text-base font-bold text-[#F8FAFC] dark:text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70]"
                  >
                    Go to Dashboard
                    <ArrowRight
                      className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenAuth?.('register')}
                    className="wt-nav-pill group inline-flex min-h-[50px] items-center justify-center gap-2.5 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-7 text-base font-bold text-[#F8FAFC] dark:text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70]"
                  >
                    Start practising for free
                    <ArrowRight
                      className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </button>
                )}
                <a
                  href="#markets"
                  className="wt-nav-pill inline-flex min-h-[50px] items-center justify-center rounded-full bg-[#DCE2EA] dark:bg-[#16191F] dark:border dark:border-white/[0.08] px-7 text-base font-semibold text-slate-800 dark:text-zinc-200 hover:bg-[#D2D9E3] dark:hover:bg-[#1E222A] dark:hover:border-white/[0.15]"
                >
                  Explore the markets
                </a>
              </div>

              <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2.5 text-sm text-slate-600 dark:text-zinc-400">
                <span className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#06825F] dark:text-emerald-400" aria-hidden="true" />
                  Virtual money only
                </span>
                <span className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#06825F] dark:text-emerald-400" aria-hidden="true" />
                  Practise at your pace
                </span>
                <span className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#06825F] dark:text-emerald-400" aria-hidden="true" />
                  No bank link needed
                </span>
              </div>
            </div>

            {/* Interactive Portfolio Preview */}
            <div className="wt-animate-fade-up relative mx-auto w-full max-w-[540px]">
              <div className="rounded-[28px] bg-[#EFF2F6] dark:bg-[#111317] dark:border dark:border-white/[0.08] p-6 shadow-[0_18px_46px_-20px_rgba(15,23,42,0.12)] dark:shadow-[0_24px_54px_-24px_rgba(0,0,0,0.85)] sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-zinc-400">
                      Practice portfolio
                    </p>
                    <p className="mt-1.5 text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100 sm:text-4xl">
                      {heroView.balance}
                    </p>
                    <p className="mt-1 text-xs font-semibold tabular-nums text-[#06825F] dark:text-emerald-400">
                      {heroView.delta} · <span className="font-normal text-slate-500 dark:text-zinc-400">Sample view</span>
                    </p>
                  </div>

                  {/* Interactive timeframe pills */}
                  <div
                    role="tablist"
                    aria-label="Sample portfolio timeframe"
                    className="inline-flex rounded-full bg-[#E1E6EE] dark:bg-[#171A20] dark:border dark:border-white/[0.06] p-1"
                  >
                    {(['1W', '1M', '6M', 'ALL'] as const).map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        role="tab"
                        aria-selected={heroTimeframe === tf}
                        onClick={() => setHeroTimeframe(tf)}
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-all duration-200 ${
                          heroTimeframe === tf
                            ? 'bg-[#EFF2F6] dark:bg-[#242831] dark:border dark:border-white/[0.10] text-slate-900 dark:text-zinc-100 shadow-sm'
                            : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                        }`}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Interactive Journey Chart */}
                <div className="mt-5 rounded-2xl bg-[#E4E9F1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                      {currentMilestone.label}: <span className="font-normal text-slate-600 dark:text-zinc-400">{currentMilestone.note}</span>
                    </span>
                  </div>

                  <svg
                    viewBox="0 0 440 150"
                    className="mt-3 w-full"
                    fill="none"
                    role="img"
                    aria-label="Illustrative portfolio performance chart"
                  >
                    <defs>
                      <linearGradient id="heroAreaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0E9F6E" stopOpacity=".20" />
                        <stop offset="100%" stopColor="#0E9F6E" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d={heroView.areaPath} fill="url(#heroAreaFill)" />
                    <path
                      d={heroView.linePath}
                      stroke="#0E9F6E"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    {heroView.milestones.map((m, idx) => {
                      const isPointActive = idx === activeMilestone;
                      return (
                        <g
                          key={m.label}
                          onMouseEnter={() => setActiveMilestone(idx)}
                          onClick={() => setActiveMilestone(idx)}
                          className="cursor-pointer"
                        >
                          <circle cx={m.x} cy={m.y} r="14" fill="transparent" />
                          <circle
                            cx={m.x}
                            cy={m.y}
                            r={isPointActive ? 5.5 : 3.5}
                            fill={isPointActive ? '#10B981' : '#71717A'}
                            className="stroke-[#EFF2F6] dark:stroke-[#16191F]"
                            strokeWidth="2.5"
                          />
                        </g>
                      );
                    })}
                  </svg>

                  {/* Interactive milestone pills */}
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {heroView.milestones.map((m, idx) => (
                      <button
                        key={m.label}
                        type="button"
                        onMouseEnter={() => setActiveMilestone(idx)}
                        onClick={() => setActiveMilestone(idx)}
                        className={`rounded-lg py-1 text-center text-[11px] font-semibold tracking-wide transition ${
                          idx === activeMilestone
                            ? 'bg-[#EFF2F6] dark:bg-[#242831] dark:border dark:border-white/[0.10] text-[#056D4F] dark:text-emerald-400'
                            : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-[#E4E9F1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-4">
                    <p className="text-xs text-slate-500 dark:text-zinc-400">Starting virtual cash</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                      ₹10,00,000
                    </p>
                    <div className="mt-2.5 h-1.5 rounded-full bg-[#D0DCE0] dark:bg-white/[0.08]">
                      <div className="h-full w-full rounded-full bg-[#06825F] dark:bg-[#10B981]" />
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#E4E9F1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-4">
                    <p className="text-xs text-slate-500 dark:text-zinc-400">Real money at risk</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-[#06825F] dark:text-emerald-400">
                      ₹0
                    </p>
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
                      100% simulated practice
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Compact inline market strip — flows directly into Markets without wasted space */}
          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-2.5 text-sm text-slate-600 dark:text-zinc-400 sm:mt-12 sm:gap-x-10">
            <span className="font-semibold text-slate-800 dark:text-zinc-200">
              One learning platform:
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#06825F] dark:bg-emerald-400" />
              Indian stocks
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-sky-600 dark:bg-sky-400" />
              US stocks
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-violet-600 dark:bg-violet-400" />
              Crypto
            </span>
          </div>
        </section>

        {/* 2. Markets — existing 3-market presentation + connected Groww-inspired mega menus */}
        <section id="markets" className="scroll-mt-24 mx-auto max-w-7xl px-4 py-12 sm:px-8 sm:py-16">
          <div ref={marketsContainerRef}>
            <div className="wt-reveal flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-xl">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#056D4F] dark:text-emerald-400">
                  YOUR WORLD OF MARKETS
                </p>
                <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-slate-900 dark:text-zinc-100 sm:text-4xl lg:text-5xl">
                  Start local. Think global.
                </h2>
                <p className="mt-3 text-base leading-7 text-slate-600 dark:text-zinc-400">
                  Build your confidence one market at a time. Select any market
                  to explore learning tools and practice routes.
                </p>
              </div>

              {/* Interactive Market Mega Menu Triggers */}
              <div
                role="group"
                aria-label="Market mega menu selector"
                className="inline-flex flex-wrap gap-1.5 rounded-full bg-[#DCE2EA] dark:bg-[#14161B] dark:border dark:border-white/[0.08] p-1.5"
              >
                <button
                  type="button"
                  onClick={() => setActiveMegaMenu(null)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
                    activeMegaMenu === null
                      ? 'bg-[#EFF2F6] dark:bg-[#232730] dark:border dark:border-white/[0.10] text-slate-900 dark:text-zinc-100 shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  All Markets
                </button>
                {(
                  [
                    { id: 'indian', label: 'Indian Stocks' },
                    { id: 'us', label: 'US Stocks' },
                    { id: 'crypto', label: 'Crypto' },
                  ] as const
                ).map((tab) => {
                  const isOpen = activeMegaMenu === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`market-mega-menu-${tab.id}`}
                      onClick={() => toggleMarketMenu(tab.id)}
                      className={`wt-nav-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
                        isOpen
                          ? 'bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 text-[#F8FAFC] dark:text-white shadow-sm'
                          : 'text-slate-700 dark:text-zinc-300 hover:bg-[#E7ECF2] dark:hover:bg-[#1E222A]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Connected Mega Menu Dropdown Panel */}
            {activeMegaMenu && (
              <MarketMegaMenu
                marketKey={activeMegaMenu}
                onClose={() => setActiveMegaMenu(null)}
              />
            )}

            {/* Preserved connected soft surface housing all 3 markets */}
            <div className="wt-reveal mt-7 rounded-[30px] bg-[#EFF2F6]/75 dark:bg-[#111317] dark:border dark:border-white/[0.08] p-5 sm:p-8 lg:p-9">
              <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3 lg:gap-10">
                {markets.map((market, marketIndex) => {
                  const isMenuSelected = activeMegaMenu === market.key;
                  const badgeTone =
                    market.accent === 'emerald'
                      ? 'bg-[#D8E7E2] text-[#066D50] dark:bg-emerald-500/10 dark:border dark:border-emerald-500/20 dark:text-emerald-300'
                      : market.accent === 'sky'
                      ? 'bg-[#DCE6F2] text-sky-700 dark:bg-sky-500/10 dark:border dark:border-sky-500/20 dark:text-sky-300'
                      : 'bg-[#E4E0F2] text-violet-700 dark:bg-violet-500/10 dark:border dark:border-violet-500/20 dark:text-violet-300';

                  const linkTone =
                    market.accent === 'emerald'
                      ? 'text-[#056D4F] dark:text-emerald-400'
                      : market.accent === 'sky'
                      ? 'text-sky-700 dark:text-sky-400'
                      : 'text-violet-700 dark:text-violet-400';

                  return (
                    <div
                      key={market.key}
                      className="wt-reveal h-full"
                      style={{ '--reveal-delay': `${marketIndex * 90}ms` } as React.CSSProperties}
                    >
                    <article
                      className={`flex h-full flex-col justify-between rounded-2xl p-2 -m-2 transition-colors duration-200 ${
                        isMenuSelected
                          ? 'bg-[#E4E9F1]/70 dark:bg-[#171A20]'
                          : ''
                      }`}
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => toggleMarketMenu(market.key)}
                          aria-expanded={isMenuSelected}
                          aria-controls={`market-mega-menu-${market.key}`}
                          className="group/header flex w-full items-center justify-between gap-3 rounded-2xl p-1 -m-1 text-left transition hover:bg-[#E4E9F1]/60 dark:hover:bg-[#181B22]"
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`flex h-11 w-11 items-center justify-center rounded-2xl text-lg font-bold transition-transform duration-200 group-hover/header:scale-105 ${badgeTone}`}
                            >
                              {market.symbol}
                            </span>
                            <div>
                              <p className="text-[11px] font-bold tracking-[0.14em] text-slate-500 dark:text-zinc-500">
                                {market.number} · {market.subtitle}
                              </p>
                              <h3 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100 group-hover/header:text-[#056D4F] dark:group-hover/header:text-emerald-300">
                                {market.name}
                              </h3>
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                              isMenuSelected
                                ? 'bg-[#06825F] text-[#F8FAFC] dark:bg-[#0A8762] dark:text-white'
                                : 'bg-[#E1E6EE] text-slate-600 dark:bg-[#181B22] dark:border dark:border-white/[0.08] dark:text-zinc-300 group-hover/header:bg-[#D5DCE7] dark:group-hover/header:bg-[#22262E]'
                            }`}
                          >
                            Menu
                            <ChevronDown
                              className={`h-3 w-3 transition-transform duration-200 ${
                                isMenuSelected ? 'rotate-180' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </span>
                        </button>

                        <p className="mt-3.5 text-sm leading-6 text-slate-600 dark:text-zinc-400">
                          {market.description}
                        </p>

                        <div className="mt-3.5 flex flex-wrap gap-2">
                          {market.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-[#E1E6EE] dark:bg-[#181B21] dark:border dark:border-white/[0.06] px-3 py-1 text-[11px] font-semibold tracking-wide text-slate-600 dark:text-zinc-300"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>

                        {/* Preserved borderless rows with polished sparkline & hover affordance */}
                        <div className="mt-5 space-y-1.5">
                          {market.examples.map((asset) => (
                            <Link
                              key={asset.name}
                              to="/dashboard"
                              className="group/row flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 -mx-3 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E4E9F1]/90 dark:hover:bg-[#181B21]"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E1E6EE] dark:bg-[#181B21] dark:border dark:border-white/[0.07] text-xs font-bold text-slate-700 dark:text-zinc-200">
                                  {asset.code}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                                    {asset.name}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-zinc-500">
                                    {asset.exchange}
                                  </p>
                                </div>
                              </div>

                              <div className="transition-transform duration-200 group-hover/row:scale-105">
                                <Sparkline down={!asset.up} />
                              </div>

                              <div className="text-right shrink-0">
                                <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                                  {asset.price}
                                </p>
                                <p
                                  className={`text-xs font-semibold tabular-nums ${
                                    asset.up
                                      ? 'text-[#06825F] dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {asset.change}
                                </p>
                              </div>
                            </Link>
                          ))}
                        </div>
                      </div>

                      <div className="mt-5 flex items-center justify-between gap-3">
                        <Link
                          to="/dashboard"
                          className={`group/link inline-flex items-center gap-2 text-sm font-bold transition-all ${linkTone}`}
                        >
                          Explore in the demo
                          <ArrowRight
                            className="h-4 w-4 transition-transform duration-200 group-hover/link:translate-x-1"
                            aria-hidden="true"
                          />
                        </Link>
                        <span className="text-xs text-slate-500 dark:text-zinc-500">
                          Illustrative prices
                        </span>
                      </div>
                    </article>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Practice Section — cohesive two-column workbench */}
        <section
          id="why-wetrade"
          className="scroll-mt-24 mx-auto max-w-7xl px-4 py-14 sm:px-8 sm:py-20"
        >
          <div className="grid gap-10 lg:grid-cols-[0.88fr_1.12fr] lg:items-center lg:gap-12">
            <div>
              <div className="wt-reveal">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#056D4F] dark:text-emerald-400">
                A SAFER PLACE TO START
              </p>
              <h2 className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-slate-900 dark:text-zinc-100 sm:text-4xl lg:text-5xl">
                Confidence comes from practice.
                <span className="mt-1 block text-[#06825F] dark:text-emerald-400">
                  Not guesswork.
                </span>
              </h2>
              <p className="mt-4 max-w-xl text-base leading-7 text-slate-600 dark:text-zinc-400">
                Watching charts is different from placing an order and holding
                a position. Practise every step with ₹10,00,000 in virtual
                capital so real decisions feel familiar first.
              </p>
              </div>

              {/* Connected 3-step selector */}
              <div id="how-it-works" className="mt-7 scroll-mt-24 space-y-2">
                {practiceStages.map((stage, index) => {
                  const isSelected = activeStageIndex === index;
                  const Icon = stage.icon;
                  return (
                    <div
                      key={stage.id}
                      className="wt-reveal"
                      style={{ '--reveal-delay': `${index * 75}ms` } as React.CSSProperties}
                    >
                    <button
                      type="button"
                      onClick={() => setActiveStageIndex(index)}
                      className={`group relative w-full rounded-2xl p-4 text-left transition-all duration-200 ${
                        isSelected
                          ? 'bg-[#EFF2F6] dark:bg-[#14171D] dark:border dark:border-white/[0.09] shadow-[0_12px_28px_-16px_rgba(15,23,42,0.14)] dark:shadow-[0_14px_30px_-16px_rgba(0,0,0,0.75)]'
                          : 'bg-transparent dark:border dark:border-transparent hover:bg-[#EFF2F6]/60 dark:hover:bg-[#12151A]'
                      }`}
                    >
                      <div className="flex items-start gap-3.5">
                        <span
                          className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 ${
                            isSelected
                              ? 'bg-[#06825F] dark:bg-[#0A8762] text-[#F8FAFC] dark:text-white'
                              : 'bg-[#DCE2EA] dark:bg-[#191C23] dark:border dark:border-white/[0.06] text-slate-600 dark:text-zinc-300 group-hover:text-slate-900 dark:group-hover:text-zinc-100'
                          }`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#056D4F] dark:text-emerald-400">
                            {stage.stepLabel}
                          </p>
                          <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-zinc-100">
                            {stage.title}
                          </h3>
                          <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-zinc-400">
                            {stage.description}
                          </p>
                        </div>
                      </div>
                    </button>
                    </div>
                  );
                })}
              </div>

              <div
                className="wt-reveal mt-7"
                style={{ '--reveal-delay': '180ms' } as React.CSSProperties}
              >
              <Link
                to="/dashboard"
                className="wt-nav-pill inline-flex items-center gap-2 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-6 py-3.5 text-sm font-bold text-[#F8FAFC] dark:text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70]"
              >
                Try the trading demo <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              </div>
            </div>

            {/* Interactive Trading Workbench Preview */}
            <div
              className="wt-reveal rounded-[28px] bg-[#EFF2F6] dark:bg-[#111317] dark:border dark:border-white/[0.08] p-6 shadow-[0_18px_46px_-20px_rgba(15,23,42,0.12)] dark:shadow-[0_24px_54px_-24px_rgba(0,0,0,0.85)] sm:p-8"
              style={{ '--reveal-delay': '110ms' } as React.CSSProperties}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-zinc-400">
                    Interactive practice desk
                  </p>
                  <p className="mt-1 text-lg font-bold text-slate-900 dark:text-zinc-100">
                    {activeStage.tabLabel}
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Practice session views"
                  className="inline-flex rounded-full bg-[#E1E6EE] dark:bg-[#171A20] dark:border dark:border-white/[0.06] p-1"
                >
                  {practiceStages.map((stage, idx) => (
                    <button
                      key={stage.id}
                      type="button"
                      role="tab"
                      aria-selected={activeStageIndex === idx}
                      onClick={() => setActiveStageIndex(idx)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 ${
                        activeStageIndex === idx
                          ? 'bg-[#EFF2F6] dark:bg-[#242831] dark:border dark:border-white/[0.10] text-slate-900 dark:text-zinc-100 shadow-sm'
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      {stage.tabLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tab 1: Interactive Order Ticket Simulation */}
              {activeStage.id === 'order' && (
                <div className="wt-panel-switch mt-6 space-y-4">
                  <div className="rounded-2xl bg-[#E4E9F1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                          NSE · Equity
                        </span>
                        <p className="text-xl font-bold text-slate-900 dark:text-zinc-100">
                          RELIANCE
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-slate-500 dark:text-zinc-400">
                          Illustrative price
                        </span>
                        <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                          ₹1,250.00
                        </p>
                      </div>
                    </div>

                    {/* Interactive Buy/Sell & Order Type */}
                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <div className="flex rounded-xl bg-[#EFF2F6] dark:bg-[#1D2028] dark:border dark:border-white/[0.06] p-1">
                        {(['BUY', 'SELL'] as const).map((side) => (
                          <button
                            key={side}
                            type="button"
                            onClick={() => setOrderSide(side)}
                            className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                              orderSide === side
                                ? side === 'BUY'
                                  ? 'bg-[#06825F] text-[#F8FAFC] dark:bg-[#0A8762] dark:text-white'
                                  : 'bg-rose-600 text-white'
                                : 'text-slate-600 dark:text-zinc-400'
                            }`}
                          >
                            {side}
                          </button>
                        ))}
                      </div>

                      <div className="flex rounded-xl bg-[#EFF2F6] dark:bg-[#1D2028] dark:border dark:border-white/[0.06] p-1">
                        {(['Market', 'Limit'] as const).map((type) => (
                          <button
                            key={type}
                            type="button"
                            onClick={() => setOrderType(type)}
                            className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                              orderType === type
                                ? 'bg-[#D7DEE8] dark:bg-[#2A2F3A] text-slate-900 dark:text-zinc-100'
                                : 'text-slate-600 dark:text-zinc-400'
                            }`}
                          >
                            {type}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Interactive Quantity Stepper */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#EFF2F6] dark:bg-[#1D2028] dark:border dark:border-white/[0.06] px-4 py-3">
                      <div>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">Quantity</p>
                        <p className="text-base font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                          {orderQty} Shares
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {[5, 10, 25].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setOrderQty(preset)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                              orderQty === preset
                                ? 'bg-[#D8E7E2] text-[#056D4F] dark:bg-emerald-500/15 dark:border dark:border-emerald-500/25 dark:text-emerald-300'
                                : 'bg-[#E4E9F1] dark:bg-[#14161B] dark:border dark:border-white/[0.06] text-slate-600 dark:text-zinc-300'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => setOrderQty((q) => Math.max(1, q - 5))}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E4E9F1] dark:bg-[#14161B] dark:border dark:border-white/[0.06] text-slate-700 dark:text-zinc-200 transition hover:bg-[#D7DEE8] dark:hover:bg-[#242831]"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => setOrderQty((q) => Math.min(200, q + 5))}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E4E9F1] dark:bg-[#14161B] dark:border dark:border-white/[0.06] text-slate-700 dark:text-zinc-200 transition hover:bg-[#D7DEE8] dark:hover:bg-[#242831]"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Calculated Order Breakdown */}
                  <div className="rounded-2xl bg-[#E4E9F1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-5 space-y-2.5 text-sm">
                    <div className="flex items-center justify-between text-slate-600 dark:text-zinc-400">
                      <span>Estimated {orderSide.toLowerCase()} value</span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                        ₹{formatInr(orderValue)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-zinc-400">
                      <span>Simulated fee (0.03%)</span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                        ₹{formatInr(simFee)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-zinc-400">
                      <span>
                        {orderSide === 'BUY' ? 'Virtual cash after buy' : 'Estimated sell proceeds'}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                        ₹{formatInr(orderSide === 'BUY' ? remainingVirtualCash : Math.max(0, orderValue - simFee))}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-medium text-slate-700 dark:text-zinc-300">
                        Real cash at risk
                      </span>
                      <span className="rounded-full bg-[#D8E7E2] dark:bg-emerald-500/10 dark:border dark:border-emerald-500/20 px-3 py-0.5 text-xs font-bold text-[#056D4F] dark:text-emerald-300">
                        ₹0 (Virtual)
                      </span>
                    </div>
                  </div>

                  <Link
                    to="/dashboard"
                    className={`wt-nav-pill flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-[#F8FAFC] dark:text-white ${
                      orderSide === 'BUY'
                        ? 'bg-[#06825F] hover:bg-[#056D4F] dark:bg-[#0A8762] dark:hover:bg-[#0C9A70] dark:border dark:border-emerald-300/20'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    Practise {orderSide} {orderQty} RELIANCE ({orderType}) in Demo
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              )}

              {/* Tab 2: Interactive Holdings & P&L Preview */}
              {activeStage.id === 'portfolio' && (
                <div className="wt-panel-switch mt-6 space-y-4">
                  <div className="rounded-2xl bg-[#E4E9F1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-5">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">
                          Simulated holdings value
                        </p>
                        <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                          ₹48,140.00
                        </p>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-xs text-slate-500 dark:text-zinc-400">
                          Unrealized P&amp;L
                        </p>
                        <p className="mt-1 text-base font-bold tabular-nums text-[#06825F] dark:text-emerald-400">
                          +₹1,440.00 (+3.08%)
                        </p>
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="flex justify-between text-xs text-slate-500 dark:text-zinc-400">
                        <span>Cash buffer: 95.3%</span>
                        <span>Invested: 4.7%</span>
                      </div>
                      <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-[#D0DCE0] dark:bg-white/[0.08]">
                        <div className="w-[95%] bg-[#06825F]/40 dark:bg-emerald-500/35" />
                        <div className="w-[5%] bg-[#06825F] dark:bg-[#10B981]" />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#E4E9F1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-4 space-y-2">
                    {sampleHoldings.map((holding, idx) => {
                      const active = idx === selectedHoldingIndex;
                      return (
                        <button
                          key={holding.symbol}
                          type="button"
                          onClick={() => setSelectedHoldingIndex(idx)}
                          className={`w-full rounded-xl px-4 py-3 text-left transition ${
                            active
                              ? 'bg-[#EFF2F6] dark:bg-[#1F232B] dark:border dark:border-white/[0.09] shadow-sm'
                              : 'dark:border dark:border-transparent hover:bg-[#EFF2F6]/60 dark:hover:bg-[#1B1E25]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                                {holding.symbol}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-zinc-400">
                                {holding.shares} shares · Avg {holding.avgPrice} → {holding.ltp}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-sm font-semibold tabular-nums text-[#06825F] dark:text-emerald-400">
                                {holding.pnl}
                              </p>
                              <p className="text-xs tabular-nums text-slate-500 dark:text-zinc-400">
                                {holding.pct}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Illustrative session view · Available virtual cash: ₹9,53,300.00
                  </p>
                </div>
              )}

              {/* Tab 3: Interactive Trade Journal Preview */}
              {activeStage.id === 'journal' && (
                <div className="wt-panel-switch mt-6 space-y-4">
                  <div className="rounded-2xl bg-[#E4E9F1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                        TCS · Long Entry @ ₹3,420
                      </span>
                      <span className="rounded-full bg-[#D8E7E2] dark:bg-emerald-500/10 dark:border dark:border-emerald-500/20 px-3 py-1 text-xs font-semibold text-[#056D4F] dark:text-emerald-300">
                        Followed plan
                      </span>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-zinc-300">
                      “Waited for price to settle near support instead of buying
                      the opening spike. Sized to 3% of virtual capital so a red
                      candle didn’t shake me out.”
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#E4E9F1] dark:bg-[#16191F] dark:border dark:border-white/[0.06] p-4 space-y-2">
                    <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                      Post-trade habit checklist
                    </p>
                    {(
                      [
                        { key: 'pullback', label: 'Waited for planned entry level' },
                        { key: 'sizing', label: 'Kept position under 5% of capital' },
                        { key: 'stop', label: 'Defined exit level before entering' },
                      ] as const
                    ).map((item) => {
                      const checked = journalChecks[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            setJournalChecks((prev) => ({
                              ...prev,
                              [item.key]: !prev[item.key],
                            }))
                          }
                          className="flex w-full items-center justify-between rounded-xl bg-[#EFF2F6] dark:bg-[#1D2028] dark:border dark:border-white/[0.06] px-3.5 py-2.5 text-left text-sm transition hover:bg-[#F5F7FA] dark:hover:bg-[#242831]"
                        >
                          <span className="font-medium text-slate-800 dark:text-zinc-200">
                            {item.label}
                          </span>
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-md transition ${
                              checked
                                ? 'bg-[#06825F] text-white dark:bg-[#0A8762]'
                                : 'bg-[#D7DEE8] dark:bg-[#14161B] dark:border dark:border-white/[0.08] text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 4. Closing Invitation — seamless on the unified canvas */}
        <section className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-8 sm:py-20">
          <div className="wt-reveal">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#056D4F] dark:text-emerald-400">
            READY WHEN YOU ARE
          </p>
          <h2 className="mt-3.5 text-3xl font-semibold tracking-tight text-slate-900 dark:text-zinc-100 sm:text-5xl">
            Make your first move at your own pace.
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600 dark:text-zinc-400 sm:text-lg">
            Open a free practice account in seconds—no bank link, no KYC, and
            no real money on the line. Practise with ₹10,00,000 in virtual
            capital and reset your balance whenever you want a fresh start.
          </p>
          </div>

          <div
            className="wt-reveal mt-6 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm font-medium text-slate-700 dark:text-zinc-300"
            style={{ '--reveal-delay': '90ms' } as React.CSSProperties}
          >
            <span className="inline-flex items-center gap-2">
              <Check className="h-4 w-4 text-[#06825F] dark:text-emerald-400" aria-hidden="true" />
              ₹10,00,000 virtual balance
            </span>
            <span className="inline-flex items-center gap-2">
              <Check className="h-4 w-4 text-[#06825F] dark:text-emerald-400" aria-hidden="true" />
              NSE stocks &amp; live crypto
            </span>
            <span className="inline-flex items-center gap-2">
              <Check className="h-4 w-4 text-[#06825F] dark:text-emerald-400" aria-hidden="true" />
              7-day account reset
            </span>
          </div>

          <div
            className="wt-reveal mt-8"
            style={{ '--reveal-delay': '160ms' } as React.CSSProperties}
          >
            {user ? (
              <Link
                to="/dashboard"
                className="wt-nav-pill group inline-flex min-h-[50px] items-center justify-center gap-2.5 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-8 text-base font-bold text-[#F8FAFC] dark:text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70]"
              >
                Enter WeTrade
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth?.('register')}
                className="wt-nav-pill group inline-flex min-h-[50px] items-center justify-center gap-2.5 rounded-full bg-[#06825F] dark:bg-[#0A8762] dark:border dark:border-emerald-300/20 px-8 text-base font-bold text-[#F8FAFC] dark:text-white hover:bg-[#056D4F] dark:hover:bg-[#0C9A70]"
              >
                Sign Up
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
        </section>
      </main>

      {/* Seamless Footer */}
      <footer className="wt-reveal relative z-10 mx-auto max-w-7xl px-4 pb-10 pt-8 sm:px-8 space-y-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <Link to="/" className="wt-nav-pill inline-flex items-center gap-2.5 rounded-xl px-1 py-1 self-start md:self-auto shrink-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#06825F] dark:bg-[#0A8762] font-black text-[#F8FAFC] dark:text-white">
              W
            </span>
            <span className="font-extrabold tracking-tight text-slate-900 dark:text-zinc-100">
              WeTrade
            </span>
          </Link>

          <p className="max-w-2xl text-xs leading-5 text-slate-600 dark:text-zinc-400">
            WeTrade is a virtual trading and financial learning project.
            Trading activity and balances are simulated and do not represent
            actual investments. Example prices and charts on this page are
            illustrative, not live market data. Virtual trading does not
            guarantee future results.
          </p>

          {user ? (
            <Link
              to="/dashboard"
              className="wt-nav-link shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold text-[#056D4F] dark:text-emerald-400 self-start md:self-auto"
            >
              Dashboard <ArrowRight className="h-4 w-4" aria-hidden="true" />
              <span className="wt-nav-underline" aria-hidden="true" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth?.('register')}
              className="wt-nav-link shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold text-[#056D4F] dark:text-emerald-400 self-start md:self-auto"
            >
              Sign Up <ArrowRight className="h-4 w-4" aria-hidden="true" />
              <span className="wt-nav-underline" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 text-xs text-slate-500 dark:border-white/[0.08] dark:text-zinc-400 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>&copy; {new Date().getFullYear()} WeTrade. Educational practice platform only.</span>
            <span className="hidden text-slate-300 dark:text-zinc-700 sm:inline">•</span>
            <DeveloperCredits />
          </div>
          <div className="flex flex-wrap items-center gap-5 font-semibold shrink-0">
            <Link to="/privacy" className="text-slate-600 transition-colors hover:text-emerald-600 dark:text-zinc-300 dark:hover:text-emerald-400">
              Privacy Policy
            </Link>
            <Link to="/terms" className="text-slate-600 transition-colors hover:text-emerald-600 dark:text-zinc-300 dark:hover:text-emerald-400">
              Terms &amp; Conditions
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
