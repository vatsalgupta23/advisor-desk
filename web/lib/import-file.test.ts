import { describe, expect, it, vi } from 'vitest';
import {
  CSV_MAX_BYTES,
  CSV_MAX_CHARS,
  checkCsvText,
  formatCost,
  formatShares,
  importBlocker,
  isDefiniteImportFailure,
  readCsvFile,
  summaryLine,
  type ImportPreviewData,
} from './import-file';

const fileLike = (over: Partial<{ size: number; type: string; name: string; text: () => Promise<string> }> = {}) => ({
  size: 40,
  type: 'text/csv',
  name: 'holdings.csv',
  text: async () => 'ticker,shares,cost_per_share\nVTI,10,200\n',
  ...over,
});

describe('readCsvFile', () => {
  it('returns the text of a small csv file', async () => {
    expect(await readCsvFile(fileLike())).toEqual({ ok: true, text: 'ticker,shares,cost_per_share\nVTI,10,200\n' });
  });
  it('accepts a .csv name even when the type is blank or odd (Windows often reports another type)', async () => {
    expect((await readCsvFile(fileLike({ type: '' }))).ok).toBe(true);
    expect((await readCsvFile(fileLike({ type: 'application/vnd.ms-excel' }))).ok).toBe(true);
  });
  it('rejects a file that is clearly another type', async () => {
    expect(await readCsvFile(fileLike({ name: 'photo.png', type: 'image/png' }))).toEqual({ ok: false, error: 'Choose a .csv file.' });
  });
  it('rejects an empty file without reading it', async () => {
    const text = vi.fn(async () => '');
    expect(await readCsvFile(fileLike({ size: 0, text }))).toEqual({ ok: false, error: 'That file is empty.' });
    expect(text).not.toHaveBeenCalled();
  });
  it('rejects a file over 100 KB before reading it', async () => {
    const text = vi.fn(async () => 'x');
    const result = await readCsvFile(fileLike({ size: CSV_MAX_BYTES + 1, text }));
    expect(result).toEqual({ ok: false, error: 'That file is larger than 100 KB. Split it into smaller files.' });
    expect(text).not.toHaveBeenCalled();
  });
  it('accepts a file of exactly 100 KB', async () => {
    expect((await readCsvFile(fileLike({ size: CSV_MAX_BYTES }))).ok).toBe(true);
  });
  it('rejects text over 100,000 characters even when the byte size passed', async () => {
    const big = 'a'.repeat(CSV_MAX_CHARS + 1);
    expect(await readCsvFile(fileLike({ text: async () => big }))).toEqual({
      ok: false,
      error: 'That file has more than 100,000 characters. Split it into smaller files.',
    });
  });
  it('rejects a file that is only whitespace', async () => {
    expect(await readCsvFile(fileLike({ text: async () => ' \r\n ' }))).toEqual({ ok: false, error: 'That file is empty.' });
  });
  it('reports a read failure in plain words', async () => {
    const failing = fileLike({
      text: async () => {
        throw new Error('boom');
      },
    });
    expect(await readCsvFile(failing)).toEqual({ ok: false, error: 'That file could not be read. Choose it again.' });
  });
});

describe('checkCsvText', () => {
  it('passes normal text and fails empty or oversized text', () => {
    expect(checkCsvText('a,b\n1,2')).toBeNull();
    expect(checkCsvText('')).toBe('That file is empty.');
    expect(checkCsvText('x'.repeat(CSV_MAX_CHARS))).toBeNull();
    expect(checkCsvText('x'.repeat(CSV_MAX_CHARS + 1))).toMatch(/100,000 characters/);
  });
});

const preview = (over: Partial<ImportPreviewData> = {}): ImportPreviewData => ({
  validCount: 12,
  errorCount: 0,
  fileError: null,
  rows: [],
  ...over,
});

describe('summaryLine', () => {
  it('says how many rows are ready and how many have problems', () => {
    expect(summaryLine(preview({ validCount: 12, errorCount: 2 }))).toBe('12 rows ready, 2 with problems');
    expect(summaryLine(preview({ validCount: 12, errorCount: 0 }))).toBe('12 rows ready, 0 with problems');
  });
  it('uses singular nouns for one row', () => {
    expect(summaryLine(preview({ validCount: 1, errorCount: 1 }))).toBe('1 row ready, 1 with problems');
  });
  it('shows the file error alone when the file as a whole cannot be used', () => {
    expect(summaryLine(preview({ validCount: 0, fileError: 'Row 1 is missing the column: shares.' }))).toBe(
      'Row 1 is missing the column: shares.',
    );
  });
});

describe('number formatting', () => {
  it('keeps shares up to 4 decimals without padding', () => {
    expect(formatShares(10)).toBe('10');
    expect(formatShares(10.12345)).toBe('10.1235');
    expect(formatShares(1234.5)).toBe('1,234.5');
    expect(formatShares(0.0001)).toBe('0.0001');
  });
  it('shows cost with at least cents and up to 4 decimals', () => {
    expect(formatCost(250)).toBe('$250.00');
    expect(formatCost(12.3456)).toBe('$12.3456');
    expect(formatCost(0.5)).toBe('$0.50');
  });
});

describe('isDefiniteImportFailure', () => {
  it('is true only for clear refusals', () => {
    expect(isDefiniteImportFailure('BAD_USER_INPUT')).toBe(true);
    expect(isDefiniteImportFailure('NOT_FOUND')).toBe(true);
    expect(isDefiniteImportFailure('TOO_MANY_REQUESTS')).toBe(true);
    expect(isDefiniteImportFailure(undefined)).toBe(false);
    expect(isDefiniteImportFailure('INTERNAL_SERVER_ERROR')).toBe(false);
  });
});

describe('importBlocker', () => {
  it('is null when every row is valid', () => {
    expect(importBlocker(preview())).toBeNull();
  });
  it('explains why the import is off when rows have problems', () => {
    expect(importBlocker(preview({ errorCount: 1 }))).toBe(
      'Fix the rows with problems in your file, then choose it again. Nothing is imported until every row is valid.',
    );
  });
  it('explains a file error', () => {
    expect(importBlocker(preview({ validCount: 0, fileError: 'The file is empty.' }))).toBe(
      'Fix the problem above in your file, then choose it again.',
    );
  });
  it('blocks when there is nothing to import', () => {
    expect(importBlocker(preview({ validCount: 0 }))).toBe('There are no rows to import.');
  });
});
