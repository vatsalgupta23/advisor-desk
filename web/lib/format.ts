const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usdCents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
const num = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export const money = (n: number) => usd.format(n);
export const price = (n: number) => usdCents.format(n);
export const count = (n: number) => num.format(n);

/** "+12.4%" / "−3.1%" with a real minus sign. */
export const signedPct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`;
export const signedMoney = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${usd.format(Math.abs(n))}`;

export const tone = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

export function longDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** "Mar 5, 2026, 11:30 PM UTC": a timestamp in UTC, so the server and the browser print the same text. */
export function utcDateTime(iso: string) {
  const text = new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC',
  });
  return `${text.replace(/\u202f/g, ' ')} UTC`;
}
