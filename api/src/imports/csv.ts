/** Thrown for CSV text that cannot be read at all. The message is plain and names the line. */
export class CsvError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(message);
    this.name = 'CsvError';
  }
}

export interface CsvRecord {
  /** Spreadsheet row number: the first record is row 1, blank lines count, a multi-line quoted value is one row. */
  row: number;
  /** A blank line: one empty, unquoted field. */
  blank: boolean;
  fields: string[];
}

/**
 * RFC 4180 reader: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF or LF,
 * a leading UTF-8 BOM. Blank lines are returned with `blank: true` so rows can be numbered like a spreadsheet.
 */
export function parseCsvRecords(input: string): CsvRecord[] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let field = '';
  let quoted = false; // inside a quoted field
  let wasQuoted = false; // current field started with a quote
  let wasQuotedRecord = false; // some field of this record was quoted, so `""` is not a blank line
  let line = 1;
  let quoteLine = 1;

  const endField = (): void => {
    fields.push(field);
    field = '';
    wasQuoted = false;
  };
  const endRecord = (): void => {
    endField();
    const blank = fields.length === 1 && fields[0] === '' && !wasQuotedRecord;
    records.push({ row: records.length + 1, blank, fields });
    fields = [];
    wasQuotedRecord = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        if (ch === '\n') line++;
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === '' && !wasQuoted) {
      quoted = true;
      wasQuoted = true;
      wasQuotedRecord = true;
      quoteLine = line;
    } else if (ch === '"') {
      throw new CsvError(
        `Line ${line}: a quote appears in the middle of a value. Put the whole value in quotes.`,
        line,
      );
    } else if (ch === ',') {
      endField();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRecord();
      line++;
    } else if (wasQuoted) {
      throw new CsvError(`Line ${line}: text after a closing quote. Separate values with commas.`, line);
    } else {
      field += ch;
    }
  }
  if (quoted)
    throw new CsvError(`Line ${quoteLine}: a quoted value is never closed. Add the closing quote.`, quoteLine);
  if (field !== '' || fields.length > 0 || wasQuoted) endRecord();
  return records;
}

export function parseCsv(text: string): string[][] {
  return parseCsvRecords(text)
    .filter((r) => !r.blank)
    .map((r) => r.fields);
}
