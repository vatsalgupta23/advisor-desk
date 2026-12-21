import { MAX_COST_PER_SHARE, MAX_SHARES, TICKER_PATTERN } from '../holdings/holding-limits';
import { CsvError, parseCsvRecords } from './csv';

export const MAX_CSV_CHARS = 100_000;
export const MAX_CSV_ROWS = 500;

export interface ImportRow {
  /** Row number as a spreadsheet shows it: the header is row 1, the first data row is row 2. */
  line: number;
  ticker: string;
  shares: number | null;
  costBasisPerShare: number | null;
  error: string | null;
  /** Informational, for a valid row that repeats a ticker from earlier in the file. */
  note: string | null;
}

export interface HoldingsCsvResult {
  rows: ImportRow[];
  validCount: number;
  errorCount: number;
  /** Set when the file as a whole cannot be used (no header, too big, unreadable). `rows` is then empty. */
  fileError: string | null;
}

const COLUMN_NAMES: Record<'ticker' | 'shares' | 'cost', string[]> = {
  ticker: ['ticker'],
  shares: ['shares'],
  cost: ['cost_per_share', 'cost basis per share', 'costbasispershare'],
};

const NUMBER = /^\d+(\.\d+)?$/;

const fileFailure = (fileError: string): HoldingsCsvResult => ({ rows: [], validCount: 0, errorCount: 0, fileError });

function parseAmount(raw: string, label: string, max: number): { value: number | null; error: string | null } {
  const text = raw.trim();
  if (text === '') return { value: null, error: `${label} is empty.` };
  if (!NUMBER.test(text)) return { value: null, error: `${label} "${text}" is not a plain positive number.` };
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return { value: null, error: `${label} must be more than 0.` };
  if (value > max) return { value: null, error: `${label} is too large.` };
  return { value, error: null };
}

/** Pure validation of a holdings CSV. Never throws; problems come back as `fileError` or per-row `error`. */
export function validateHoldingsCsv(text: string): HoldingsCsvResult {
  if (text.length > MAX_CSV_CHARS) {
    return fileFailure(`The file is too large. The limit is ${MAX_CSV_CHARS.toLocaleString('en-US')} characters.`);
  }
  let records;
  try {
    records = parseCsvRecords(text);
  } catch (e) {
    if (e instanceof CsvError) return fileFailure(e.message);
    throw e;
  }
  if (records.length === 0) return fileFailure('The file is empty. Add a header row and at least one holding.');

  const [header, ...data] = records;
  const names = header.fields.map((f) => f.trim().toLowerCase());
  const indexOf = (key: keyof typeof COLUMN_NAMES): number | 'duplicate' | -1 => {
    const hits = names.flatMap((n, i) => (COLUMN_NAMES[key].includes(n) ? [i] : []));
    return hits.length > 1 ? 'duplicate' : (hits[0] ?? -1);
  };
  const cols = { ticker: indexOf('ticker'), shares: indexOf('shares'), cost: indexOf('cost') };
  const missing = [
    cols.ticker === -1 ? 'ticker' : null,
    cols.shares === -1 ? 'shares' : null,
    cols.cost === -1 ? 'cost_per_share' : null,
  ].filter((m): m is string => m !== null);
  if (missing.length > 0) {
    return fileFailure(`Row 1 is missing the column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`);
  }
  if (cols.ticker === 'duplicate' || cols.shares === 'duplicate' || cols.cost === 'duplicate') {
    return fileFailure('Row 1 has the same column more than once.');
  }
  if (data.length === 0) return fileFailure('The file has a header but no holdings.');
  if (data.length > MAX_CSV_ROWS) {
    return fileFailure(`The file has ${data.length} holdings. The limit is ${MAX_CSV_ROWS} per import.`);
  }

  const firstLine = new Map<string, number>();
  const rows: ImportRow[] = data.map((rec) => {
    const rawTicker = (rec.fields[cols.ticker as number] ?? '').trim();
    const ticker = rawTicker.toUpperCase();
    const shares = parseAmount(rec.fields[cols.shares as number] ?? '', 'Shares', MAX_SHARES);
    const cost = parseAmount(rec.fields[cols.cost as number] ?? '', 'Cost per share', MAX_COST_PER_SHARE);
    const problems: string[] = [];
    if (!TICKER_PATTERN.test(rawTicker)) {
      problems.push(
        rawTicker === ''
          ? 'Ticker is empty.'
          : `Ticker "${rawTicker.slice(0, 20)}" must be 1-10 letters, e.g. AAPL or BRK.B.`,
      );
    }
    if (shares.error) problems.push(shares.error);
    if (cost.error) problems.push(cost.error);

    let note: string | null = null;
    if (problems.length === 0) {
      const earlier = firstLine.get(ticker);
      if (earlier === undefined) firstLine.set(ticker, rec.line);
      else note = `Combined with line ${earlier} at an average cost.`;
    }
    return {
      line: rec.line,
      ticker,
      shares: shares.value,
      costBasisPerShare: cost.value,
      error: problems.length > 0 ? problems.join(' ') : null,
      note,
    };
  });
  const errorCount = rows.filter((r) => r.error !== null).length;
  return { rows, validCount: rows.length - errorCount, errorCount, fileError: null };
}
