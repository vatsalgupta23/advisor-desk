import { MAX_CSV_CHARS, MAX_CSV_ROWS, validateHoldingsCsv } from './holdings-import';

describe('validateHoldingsCsv', () => {
  it('accepts a clean file', () => {
    const r = validateHoldingsCsv('ticker,shares,cost_per_share\nAAPL,10,150.5\nvti,2.5,200\n');
    expect(r).toMatchObject({ validCount: 2, errorCount: 0, fileError: null });
    expect(r.rows[1]).toMatchObject({ line: 3, ticker: 'VTI', shares: 2.5, costBasisPerShare: 200, error: null });
  });

  it('handles a BOM, CRLF, any header case and order, alternate cost names and extra columns', () => {
    const csv = '\uFEFF Cost Basis Per Share ,NOTE,SHARES,Ticker\r\n150,hello,10,aapl\r\n\r\n';
    const r = validateHoldingsCsv(csv);
    expect(r.fileError).toBeNull();
    expect(r.rows).toEqual([
      { line: 2, ticker: 'AAPL', shares: 10, costBasisPerShare: 150, error: null, note: null },
    ]);
    expect(validateHoldingsCsv('ticker,shares,costBasisPerShare\nA,1,1').validCount).toBe(1);
  });

  it('handles quoted fields with commas', () => {
    const r = validateHoldingsCsv('ticker,shares,cost_per_share,note\nAAPL,"1,000",5,"a, b"');
    expect(r.rows[0].error).toMatch(/Shares "1,000"/); // thousands separators are not accepted
    expect(validateHoldingsCsv('ticker,shares,cost_per_share,note\nAAPL,"10",5,"a, b"').validCount).toBe(1);
  });

  it('reports a missing column as a file error', () => {
    const r = validateHoldingsCsv('ticker,shares\nAAPL,1');
    expect(r.fileError).toBe('Row 1 is missing the column: cost_per_share.');
    expect(r.rows).toEqual([]);
  });

  it('reports a repeated column, an empty file, a header with no rows and an unclosed quote', () => {
    expect(validateHoldingsCsv('ticker,Ticker,shares,cost_per_share\nA,B,1,1').fileError).toMatch(/more than once/);
    expect(validateHoldingsCsv('\n\n').fileError).toMatch(/empty/);
    expect(validateHoldingsCsv('ticker,shares,cost_per_share\n').fileError).toMatch(/no holdings/);
    expect(validateHoldingsCsv('ticker,shares,cost_per_share\n"AAPL,1,1').fileError).toMatch(/Line 2/);
  });

  it('allows 500 rows and rejects 501', () => {
    const body = (n: number) => Array.from({ length: n }, () => 'AAPL,1,1').join('\n');
    expect(validateHoldingsCsv(`ticker,shares,cost_per_share\n${body(MAX_CSV_ROWS)}`).validCount).toBe(MAX_CSV_ROWS);
    expect(validateHoldingsCsv(`ticker,shares,cost_per_share\n${body(MAX_CSV_ROWS + 1)}`).fileError).toMatch(/501/);
  });

  it('rejects text over the character limit before parsing', () => {
    expect(validateHoldingsCsv('x'.repeat(MAX_CSV_CHARS + 1)).fileError).toMatch(/too large/);
  });

  it('gives each bad row its own spreadsheet row number and plain message', () => {
    const csv = [
      'ticker,shares,cost_per_share',
      'AAPL,10,100', // 2 ok
      'AAPL1,10,100', // 3 bad ticker
      'MSFT,abc,100', // 4 bad shares
      'GOOG,5,-1', // 5 bad cost
      '', // 6 blank
      ',0,0', // 7 everything wrong
      'VTI,1e9999,1', // 8 not a plain number
      'BRK.B,1,1', // 9 ok
      'TSLA,1000000000001,1', // 10 too many shares
    ].join('\n');
    const r = validateHoldingsCsv(csv);
    const byLine = Object.fromEntries(r.rows.map((x) => [x.line, x.error]));
    expect(byLine[2]).toBeNull();
    expect(byLine[3]).toMatch(/Ticker "AAPL1" must be 1-10 letters/);
    expect(byLine[4]).toMatch(/Shares "abc" is not a plain positive number/);
    expect(byLine[5]).toMatch(/Cost per share "-1"/);
    expect(byLine[7]).toMatch(/Ticker is empty.*Shares must be more than 0.*Cost per share must be more than 0/);
    expect(byLine[8]).toMatch(/Shares "1e9999"/);
    expect(byLine[9]).toBeNull();
    expect(byLine[10]).toMatch(/Shares is too large/);
    expect(r).toMatchObject({ validCount: 2, errorCount: 6 });
  });

  it('treats a repeated ticker as another lot and notes it', () => {
    const r = validateHoldingsCsv('ticker,shares,cost_per_share\nAAPL,1,1\naapl,1,3\nAAPL,1,5');
    expect(r.errorCount).toBe(0);
    expect(r.rows.map((x) => x.note)).toEqual([
      null,
      'Combined with line 2 at an average cost.',
      'Combined with line 2 at an average cost.',
    ]);
  });
});
