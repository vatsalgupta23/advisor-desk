export const MIN_DUE_DATE = '2000-01-01';
export const MAX_DUE_DATE = '2100-12-31';
export const DUE_DATE_MESSAGE = `Due date must be a real date between ${MIN_DUE_DATE} and ${MAX_DUE_DATE}.`;

/** True for a YYYY-MM-DD string that is a real calendar date within 2000-01-01..2100-12-31. */
export function isValidDueDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  // Round-trip: 2026-02-30 would roll over to March and no longer match.
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) return false;
  return value >= MIN_DUE_DATE && value <= MAX_DUE_DATE;
}
