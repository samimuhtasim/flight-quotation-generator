export const CURRENCIES = [
  'BDT', 'USD', 'EUR', 'GBP', 'INR', 'AED', 'SAR', 'QAR', 'KWD', 'OMR', 'BHD',
  'MYR', 'SGD', 'THB', 'CNY', 'HKD', 'JPY', 'KRW', 'AUD', 'NZD', 'CAD', 'CHF',
  'TRY', 'NPR', 'LKR', 'PKR',
] as const;

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Keeps decimals the user supplied, so a total is never silently altered. */
export function formatAmount(amount: number): string {
  return Number.isInteger(amount) ? whole.format(amount) : cents.format(amount);
}

export function formatMoney(amount: number, currency: string): string {
  return `${currency.trim().toUpperCase() || 'BDT'} ${formatAmount(amount)}`;
}

/** Accepts "138,988", "1,38,988" and "BDT 138988". */
export function parseAmount(input: string): number | null {
  const text = input.replace(/[^\d.]/g, '');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}