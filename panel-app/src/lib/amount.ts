import { fa } from './format';

/** «۲۰ میلیون», «2,500,000» or nothing. NaN when it cannot be read. */
export function amount(text: string): number | null {
  if (!text.trim()) return null;
  const plain = Match.normalize(text).replace(/[, ]/g, '');
  if (/^\d{1,15}$/.test(plain)) return Number(plain);
  return Match.prices(text)[0] ?? NaN;
}

export function amountText(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '';
  if (value >= 1e9 && value % 1e8 === 0) return `${fa(value / 1e9)} میلیارد`;
  if (value >= 1e6 && value % 1e5 === 0) return `${fa(value / 1e6)} میلیون`;
  if (value >= 1e3 && value % 1e3 === 0) return `${fa(value / 1e3)} هزار`;
  return fa(value);
}
