/**
 * Browser-side checks for the CSV import. The server checks everything again; these only
 * save a round trip and give plain messages for the obvious mistakes.
 */

export const CSV_MAX_BYTES = 100 * 1024;
export const CSV_MAX_CHARS = 100_000;

export interface ImportRowData {
  line: number;
  ticker: string;
  shares: number | null;
  costBasisPerShare: number | null;
  error: string | null;
  note: string | null;
}

export interface ImportPreviewData {
  validCount: number;
  errorCount: number;
  fileError: string | null;
  rows: ImportRowData[];
}

export type CsvRead = { ok: true; text: string } | { ok: false; error: string };

interface FileLike {
  size: number;
  type: string;
  name: string;
  text: () => Promise<string>;
}

const EMPTY = 'That file is empty.';
const TOO_BIG = 'That file is larger than 100 KB. Split it into smaller files.';
const TOO_MANY_CHARS = 'That file has more than 100,000 characters. Split it into smaller files.';

/** Length and emptiness checks on the text itself. Returns an error message, or null when fine. */
export function checkCsvText(text: string): string | null {
  if (text.trim() === '') return EMPTY;
  if (text.length > CSV_MAX_CHARS) return TOO_MANY_CHARS;
  return null;
}

/**
 * Reads a chosen file as text. The size is checked first so a huge file is never loaded.
 * The type is only a hint (browsers report odd types for .csv files), so the name counts too.
 */
export async function readCsvFile(file: FileLike): Promise<CsvRead> {
  if (file.size === 0) return { ok: false, error: EMPTY };
  if (file.size > CSV_MAX_BYTES) return { ok: false, error: TOO_BIG };
  const looksCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv' || file.type === 'text/plain' || file.type === '';
  const isOtherKnownType = file.type !== '' && !/^(text\/|application\/(vnd\.ms-excel|csv))/.test(file.type);
  if (!looksCsv && isOtherKnownType) return { ok: false, error: 'Choose a .csv file.' };
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: 'That file could not be read. Choose it again.' };
  }
  const problem = checkCsvText(text);
  return problem ? { ok: false, error: problem } : { ok: true, text };
}

const rowWord = (n: number) => (n === 1 ? 'row' : 'rows');

/** "12 rows ready, 2 with problems", or the file error when the file as a whole is unusable. */
export function summaryLine(p: ImportPreviewData): string {
  if (p.fileError) return p.fileError;
  return `${p.validCount} ${rowWord(p.validCount)} ready, ${p.errorCount} with problems`;
}

/** Why the import button is off, or null when it can be used. */
export function importBlocker(p: ImportPreviewData): string | null {
  if (p.fileError) return 'Fix the problem above in your file, then choose it again.';
  if (p.errorCount > 0) {
    return 'Fix the rows with problems in your file, then choose it again. Nothing is imported until every row is valid.';
  }
  if (p.validCount === 0) return 'There are no rows to import.';
  return null;
}

/** Shares keep up to 4 decimals (the column's scale), without trailing zeros. */
export const formatShares = (n: number): string =>
  n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 4 });

/** Cost per share: at least cents, up to 4 decimals as entered. */
export const formatCost = (n: number): string =>
  '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export const UNCERTAIN_IMPORT =
  'The import may not have finished. Check the holdings table before trying again.';

const DEFINITE_CODES = ['BAD_USER_INPUT', 'NOT_FOUND', 'UNAUTHENTICATED', 'FORBIDDEN', 'TOO_MANY_REQUESTS'];

export const RATE_LIMITED_IMPORT = 'Too many imports in a minute. Wait a moment and try again.';

/** True when the API clearly refused the import, so nothing was written and a retry is safe. */
export const isDefiniteImportFailure = (code: string | undefined): boolean =>
  code !== undefined && DEFINITE_CODES.includes(code);
