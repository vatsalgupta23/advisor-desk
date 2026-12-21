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

export interface FillResult {
  rows: TargetRowInput[];
  /** True when there were more than the row limit and only the largest were kept. */
  truncated: boolean;
}

/**
 * Current weights rounded to 2 decimals; the rounding remainder goes to the largest row so the total is exactly 100.
 * Holdings that round to 0.00 are dropped, and only the 50 largest are kept, so the result can always be saved.
 */
export function fillFromHoldings(positions: { ticker: string; weightPct: number }[]): FillResult {
  const ranked = positions
    .map((p) => ({ ticker: p.ticker, w: p.weightPct }))
    .filter((p) => Math.round(p.w * 100) > 0)
    .sort((a, b) => b.w - a.w); // stable: ties keep their original order
  const truncated = ranked.length > MAX_TARGET_ROWS;
  const top = ranked.slice(0, MAX_TARGET_ROWS);
  // When the tail is dropped, scale what is left back up to 100 so the remainder below is only rounding.
  const sumW = top.reduce((s, p) => s + p.w, 0);
  const scale = truncated && sumW > 0 ? 100 / sumW : 1;
  const kept = top.map((p) => ({ ticker: p.ticker, h: Math.round(p.w * scale * 100) })).filter((p) => p.h > 0);
  if (kept.length === 0) return { rows: [], truncated: false };
  kept[0].h += 10000 - kept.reduce((s, p) => s + p.h, 0);
  // Show rows in the original holdings order.
  const byTicker = new Map(kept.map((p) => [p.ticker, p.h]));
  const rows = positions.filter((p) => byTicker.has(p.ticker)).map((p) => ({ ticker: p.ticker, targetPct: pct2(byTicker.get(p.ticker)! / 100) }));
  return { rows, truncated };
}

/** Sum of every row whose percent parses as a number, valid or not; null when none do. For the live total. */
export function rawTotal(rows: TargetRowInput[]): number | null {
  let total = 0;
  let any = false;
  for (const r of rows) {
    const t = r.targetPct.trim();
    if (!t) continue;
    const n = Number(t);
    if (Number.isFinite(n)) {
      total += n;
      any = true;
    }
  }
  return any ? total : null;
}

export const totalMessage = (total: number | null) =>
  total === null
    ? 'Total — must be 100 %'
    : Math.round(total * 100) === 10000 ? `Total ${pct2(total)} %` : `Total ${pct2(total)} % — must be 100 %`;

export function tradeLabel(r: { action: 'BUY' | 'SELL' | 'HOLD'; tradeShares: number; tradeValue: number }): string {
  if (r.action === 'HOLD') return 'Hold';
  const verb = r.action === 'BUY' ? 'Buy' : 'Sell';
  const unit = r.tradeShares === 1 ? 'share' : 'shares';
  return `${verb} ${count(r.tradeShares)} ${unit} · ${money(Math.abs(r.tradeValue))}`;
}

/** "+4.2 pts" / "−3.1 pts" with a real minus sign. */
export const driftLabel = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)} pts`;
