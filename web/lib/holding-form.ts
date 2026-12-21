/** Input checks shared by the holding Server Actions and the inline editor. Same limits as the API. */

export const MAX_AMOUNT = 1e12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^\s*(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/;
const TICKER = /^[A-Za-z.]{1,10}$/;

export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
export const isTicker = (v: unknown): v is string => typeof v === 'string' && TICKER.test(v);

/** Parses a positive amount up to MAX_AMOUNT; null for empty, non-numeric, zero, negative or too large. */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw !== 'string' || !DECIMAL.test(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT ? n : null;
}

const isAmount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT;

export type HoldingEdit =
  | { ok: true; value: { id: string; shares: number; costBasisPerShare: number } }
  | { ok: false; error: string };

export function parseHoldingEdit(form: FormData): HoldingEdit {
  const id = form.get('holdingId');
  if (!isUuid(id)) return { ok: false, error: 'That holding could not be found.' };
  const shares = parseAmount(form.get('shares'));
  if (shares === null) return { ok: false, error: 'Shares must be a number above 0 and at most 1,000,000,000,000.' };
  const cost = parseAmount(form.get('costBasisPerShare'));
  if (cost === null) return { ok: false, error: 'Price paid must be a number above 0 and at most 1,000,000,000,000.' };
  return { ok: true, value: { id, shares, costBasisPerShare: cost } };
}

export interface RestoreInput {
  clientId: string;
  ticker: string;
  shares: number;
  costBasisPerShare: number;
}

/** Returns an error message, or null when the input is fine to send. */
export function validateRestore(input: RestoreInput): string | null {
  if (!input || typeof input !== 'object') return 'Nothing to restore.';
  if (!isUuid(input.clientId)) return 'That client could not be found.';
  if (!isTicker(input.ticker)) return 'That ticker is not valid.';
  if (!isAmount(input.shares) || !isAmount(input.costBasisPerShare)) return 'Shares and price paid must be above 0 and at most 1,000,000,000,000.';
  return null;
}

/** Copy for the toast shown after a removal. `formatShares` is passed in so this stays dependency-free. */
export function undoToastCopy(ticker: string, shares: number, formatShares: (n: number) => string = (n) => String(n)) {
  const unit = shares === 1 ? 'share' : 'shares';
  return { message: `Removed ${formatShares(shares)} ${unit} of ${ticker}.`, actionLabel: 'Undo' };
}
