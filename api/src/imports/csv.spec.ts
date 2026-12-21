import { CsvError, parseCsv, parseCsvRecords } from './csv';

describe('parseCsv', () => {
  it('reads plain rows with LF and a trailing newline', () => {
    expect(parseCsv('a,b\n1,2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('reads CRLF line endings and a final line with no newline', () => {
    expect(parseCsv('a,b\r\n1,2\r\n3,4')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('strips a UTF-8 BOM', () => {
    expect(parseCsv('\uFEFFticker,shares\nAAPL,1')).toEqual([
      ['ticker', 'shares'],
      ['AAPL', '1'],
    ]);
  });

  it('keeps commas, doubled quotes and newlines inside quoted fields', () => {
    expect(parseCsv('a,b\n"x, y","say ""hi""\nthere"\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"\nthere'],
    ]);
  });

  it('ignores blank lines, including trailing ones', () => {
    expect(parseCsv('a\n\n1\n\n\n')).toEqual([['a'], ['1']]);
  });

  it('keeps empty fields', () => {
    expect(parseCsv('a,b,c\n1,,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '', '3'],
    ]);
  });

  it('keeps a quoted empty value as a row', () => {
    expect(parseCsv('a\n""\n')).toEqual([['a'], ['']]);
  });

  it('returns nothing for empty text', () => {
    expect(parseCsv('')).toEqual([]);
  });

  it('names the line of an unclosed quote', () => {
    expect.assertions(2);
    try {
      parseCsv('a,b\n1,2\n3,"oops\n4,5\n');
    } catch (e) {
      expect(e).toBeInstanceOf(CsvError);
      expect((e as CsvError).message).toContain('Row 3');
    }
  });

  it('numbers a parser error by record, not physical line', () => {
    expect(() => parseCsv('a\n"x\ny"\nz"q')).toThrow(/Row 3/);
  });

  it('rejects a stray quote and text after a closing quote, with the line', () => {
    expect(() => parseCsv('a\nx"y')).toThrow(/Row 2/);
    expect(() => parseCsv('a\n"x"y')).toThrow(/Row 2/);
  });

  it('numbers records as spreadsheet rows: blank rows count, a quoted newline does not add a row', () => {
    const recs = parseCsvRecords('a\n\n"x\ny"\nz\n');
    expect(recs.map((r) => [r.row, r.blank])).toEqual([
      [1, false],
      [2, true],
      [3, false],
      [4, false],
    ]);
  });
});
