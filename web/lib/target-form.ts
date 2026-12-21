import { count, money } from './format';

/** Input checks and copy for the target allocation editor. Same limits as the API. */

export const MAX_TARGET_ROWS = 50;
const TICKER = /^[A-Za-z.]{1,10}$/;
const PCT = /^\d+(\.\d+)?$|^\.\d+$/;

export interface TargetRowInput {
  ticker: string;
  targetPct: string;
}
export interface TargetRow {
  ticker: string;
  targetPct: number;
}

export type TargetParse =
  | { ok: true; value: TargetRow[] }
  | { ok: false; errors: Record<number, string>; total: number; message?: string };

const pct2 = (n: number) => n.toFixed(2);

/** Validates the editor rows. Blank rows are ignored; `errors` is keyed by the row's index in `rows`. */
export function parseTargetRows(rows: TargetRowInput[]): TargetParse {
  const errors: Record<number, string> = {};
  const value: TargetRow[] = [];
  const seen = new Set<string>();
  let hundredths = 0; // whole hundredths of a percent, so the sum is exact
  let used = 0;

  rows.forEach((r, i) => {
    const ticker = r.ticker.trim();
    const pct = r.targetPct.trim();
    if (!ticker && !pct) return;
    used += 1;
    if (!TICKER.test(ticker)) {
      errors[i] = 'Ticker must be 1 to 10 letters or dots.';
      return;
    }
    const upper = ticker.toUpperCase();
    if (seen.has(upper)) {
      errors[i] = `${upper} appears twice.`;
      return;
    }
    seen.add(upper);
    if (!PCT.test(pct)) {
      errors[i] = 'Enter a percent above 0 and at most 100.';
      return;
    }
    const n = Number(pct);
    if (!(n > 0 && n <= 100)) {
      errors[i] = 'Enter a percent above 0 and at most 100.';
      return;
    }
    const h = Math.round(n * 100);
    if (Math.abs(h - n * 100) > 1e-6) {
      errors[i] = 'Use at most 2 decimal places.';
      return;
    }
    hundredths += h;
    value.push({ ticker: upper, targetPct: h / 100 });
  });

  const total = hundredths / 100;
  if (used === 0) return { ok: false, errors, total, message: 'Add at least one row, or clear the target.' };
  if (used > MAX_TARGET_ROWS) return { ok: false, errors, total, message: `A target can have at most ${MAX_TARGET_ROWS} rows.` };
  if (Object.keys(errors).length > 0) return { ok: false, errors, total };
  if (hundredths !== 10000) {
    return { ok: false, errors, total, message: `Targets add up to ${pct2(total)}%; they must add up to 100%.` };
  }
  return { ok: true, value };
}

/** Current weights rounded to 2 decimals; the rounding remainder goes to the largest row so the total is exactly 100. */
export function fillFromHoldings(positions: { ticker: string; weightPct: number }[]): TargetRowInput[] {
  if (positions.length === 0) return [];
  const hundredths = positions.map((p) => Math.round(p.weightPct * 100));
  const remainder = 10000 - hundredths.reduce((s, h) => s + h, 0);
  let largest = 0;
  hundredths.forEach((h, i) => {
    if (h > hundredths[largest]) largest = i;
  });
  hundredths[largest] += remainder;
  return positions.map((p, i) => ({ ticker: p.ticker, targetPct: pct2(hundredths[i] / 100) }));
}

export const totalMessage = (total: number) =>
  Math.round(total * 100) === 10000 ? `Total ${pct2(total)} %` : `Total ${pct2(total)} % — must be 100 %`;

export function tradeLabel(r: { action: 'BUY' | 'SELL' | 'HOLD'; tradeShares: number; tradeValue: number }): string {
  if (r.action === 'HOLD') return 'Hold';
  const verb = r.action === 'BUY' ? 'Buy' : 'Sell';
  const unit = r.tradeShares === 1 ? 'share' : 'shares';
  return `${verb} ${count(r.tradeShares)} ${unit} · ${money(Math.abs(r.tradeValue))}`;
}

/** "+4.2 pts" / "−3.1 pts" with a real minus sign. */
export const driftLabel = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)} pts`;
