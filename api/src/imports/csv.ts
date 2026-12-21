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
  /** 1-based line the record starts on, counting blank lines (what a spreadsheet shows as the row number). */
  line: number;
  fields: string[];
}

/**
 * RFC 4180 reader: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF or LF,
 * a leading UTF-8 BOM. Blank lines are skipped, but still counted in `line`.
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
  let recordLine = 1;
  let quoteLine = 1;

  const endField = (): void => {
    fields.push(field);
    field = '';
    wasQuoted = false;
  };
  const endRecord = (): void => {
    endField();
    const blank = fields.length === 1 && fields[0] === '' && !wasQuotedRecord;
    if (!blank) records.push({ line: recordLine, fields });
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
      throw new CsvError(`Line ${line}: a quote appears in the middle of a value. Put the whole value in quotes.`, line);
    } else if (ch === ',') {
      endField();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRecord();
      line++;
      recordLine = line;
    } else if (wasQuoted) {
      throw new CsvError(`Line ${line}: text after a closing quote. Separate values with commas.`, line);
    } else {
      field += ch;
    }
  }
  if (quoted) throw new CsvError(`Line ${quoteLine}: a quoted value is never closed. Add the closing quote.`, quoteLine);
  if (field !== '' || fields.length > 0 || wasQuoted) endRecord();
  return records;
}

export function parseCsv(text: string): string[][] {
  return parseCsvRecords(text).map((r) => r.fields);
}
