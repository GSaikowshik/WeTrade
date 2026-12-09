import React from 'react';

interface InstrumentStatusBadgeProps {
  marketStatus?: string;
  dataType?: string;
  isStale?: boolean;
  isSupported?: boolean;
  hasValue?: boolean;
}

export const InstrumentStatusBadge: React.FC<InstrumentStatusBadgeProps> = ({
  marketStatus = 'unknown',
  dataType = 'unavailable',
  isStale = false,
  isSupported = true,
  hasValue = true,
}) => {
  if (!isSupported || !hasValue || dataType === 'unavailable') {
    return (
      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
        Unavailable
      </span>
    );
  }
  if (isStale) {
    return (
      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
        Stale
      </span>
    );
  }
  if (dataType === 'realtime' && marketStatus === 'open') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
        Live
      </span>
    );
  }
  if (marketStatus === 'open') {
    return (
      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
        Delayed
      </span>
    );
  }
  if (marketStatus === 'pre_market') {
    return (
      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30">
        Pre-Market
      </span>
    );
  }
  if (marketStatus === 'post_market') {
    return (
      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30">
        Post-Market
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
      Closed
    </span>
  );
};
