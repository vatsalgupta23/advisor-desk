/** Input checks and copy for client notes and follow-up tasks. Same limits as the API. */

export const NOTE_MAX = 2000;
export const TITLE_MAX = 200;
export const MIN_DUE = '2000-01-01';
export const MAX_DUE = '2100-12-31';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_ERROR = `Due date must be a real date between ${MIN_DUE} and ${MAX_DUE}.`;

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** True for a real calendar date (no 2025-02-29) inside the allowed range. */
export function isValidDueDate(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const m = DATE.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return false;
  return v >= MIN_DUE && v <= MAX_DUE; // same-shape strings compare correctly
}

export function parseNoteInput(raw: unknown): Parsed<string> {
  const body = typeof raw === 'string' ? raw.trim() : '';
  if (!body) return { ok: false, error: 'Write a note first.' };
  if (body.length > NOTE_MAX) return { ok: false, error: 'A note can be at most 2,000 characters.' };
  return { ok: true, value: body };
}

export function parseTaskInput(raw: { title?: unknown; dueDate?: unknown }): Parsed<{ title: string; dueDate: string }> {
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) return { ok: false, error: 'Enter a title for the task.' };
  if (title.length > TITLE_MAX) return { ok: false, error: 'A title can be at most 200 characters.' };
  const dueDate = typeof raw.dueDate === 'string' ? raw.dueDate.trim() : '';
  if (!isValidDueDate(dueDate)) return { ok: false, error: DATE_ERROR };
  return { ok: true, value: { title, dueDate } };
}

/** "1,234 / 2,000" */
export const noteCountLabel = (n: number) => `${n.toLocaleString('en-US')} / ${NOTE_MAX.toLocaleString('en-US')}`;
