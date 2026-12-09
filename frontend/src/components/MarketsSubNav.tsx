import React from 'react';
import { Link, useLocation } from 'react-router-dom';

const subNavItems = [
  { label: 'Overview', to: '/markets/overview' },
  { label: 'Indian Markets', to: '/markets/india' },
  { label: 'US Markets', to: '/markets/us' },
  { label: 'Global Markets', to: '/markets/global' },
  { label: 'Indices', to: '/markets/indices' },
  { label: 'Stocks', to: '/markets/stocks' },
  { label: 'Sectors', to: '/markets/sectors' },
  { label: 'Market Movers', to: '/markets/movers' },
  { label: 'Trading Terminal', to: '/markets' },
];

export const MarketsSubNav: React.FC = () => {
  const location = useLocation();

  return (
    <nav
      aria-label="Markets sections"
      className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-slate-200/80 dark:border-white/10 no-scrollbar"
    >
      {subNavItems.map((item) => {
        const isActive =
          item.to === '/markets'
            ? location.pathname === '/markets'
            : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
        return (
          <Link
            key={item.to}
            to={item.to}
            className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
              isActive
                ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
                : 'bg-white dark:bg-dark-surface text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10 hover:border-emerald-300 hover:text-emerald-700 dark:hover:text-emerald-300'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
};
