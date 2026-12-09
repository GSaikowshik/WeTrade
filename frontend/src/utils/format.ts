export const toNum = (val: number | string | null | undefined): number => {
  if (val === null || val === undefined) return 0;
  const num = typeof val === 'number' ? val : parseFloat(String(val));
  return isNaN(num) ? 0 : num;
};

export const fmtMoney = (val: number | string | null | undefined, decimals = 2): string => {
  return toNum(val).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

export const fmtPct = (val: number | string | null | undefined, decimals = 2): string => {
  return toNum(val).toFixed(decimals);
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  GBP: '£',
  EUR: '€',
  JPY: '¥',
  HKD: 'HK$',
  CNY: '¥',
  KRW: '₩',
  AUD: 'A$',
};

export const fmtCurrencyValue = (
  val: number | string | null | undefined,
  currency = 'INR',
  decimals = 2
): string => {
  if (val === null || val === undefined) return '—';
  const num = toNum(val);
  const sym = CURRENCY_SYMBOLS[currency.toUpperCase()] ?? `${currency} `;
  const locale = currency.toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
  return `${sym}${num.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
};

export const fmtIndexValue = (
  val: number | string | null | undefined,
  decimals = 2
): string => {
  if (val === null || val === undefined) return '—';
  return toNum(val).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

