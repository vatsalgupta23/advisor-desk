import { describe, expect, it } from 'vitest';
import { utcDateTime } from './format';

describe('utcDateTime', () => {
  it('formats in UTC whatever the machine time zone is, and says so', () => {
    expect(utcDateTime('2026-03-05T23:30:00.000Z')).toBe('Mar 5, 2026, 11:30 PM UTC');
    expect(utcDateTime('2026-03-06T00:05:00.000Z')).toBe('Mar 6, 2026, 12:05 AM UTC');
  });
});
