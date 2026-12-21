import { describe, expect, it } from 'vitest';
import { MAX_DUE, MIN_DUE, noteCountLabel, parseNoteInput, parseTaskInput } from './task-form';

describe('parseNoteInput', () => {
  it('trims and accepts 1 to 2,000 characters', () => {
    expect(parseNoteInput('  Called about the move  ')).toEqual({ ok: true, value: 'Called about the move' });
    expect(parseNoteInput('a'.repeat(2000)).ok).toBe(true);
  });
  it('rejects empty, whitespace-only and too long', () => {
    expect(parseNoteInput('   ')).toEqual({ ok: false, error: 'Write a note first.' });
    expect(parseNoteInput(undefined).ok).toBe(false);
    expect(parseNoteInput('a'.repeat(2001))).toEqual({ ok: false, error: 'A note can be at most 2,000 characters.' });
    expect(parseNoteInput(`  ${'a'.repeat(2000)}  `).ok).toBe(true); // the limit applies after trimming
  });
});

describe('parseTaskInput', () => {
  it('trims the title and accepts a real date in range', () => {
    expect(parseTaskInput({ title: '  Send the 83(b) copy ', dueDate: '2026-12-31' })).toEqual({
      ok: true,
      value: { title: 'Send the 83(b) copy', dueDate: '2026-12-31' },
    });
    expect(parseTaskInput({ title: 'x'.repeat(200), dueDate: MIN_DUE }).ok).toBe(true);
    expect(parseTaskInput({ title: 'x', dueDate: MAX_DUE }).ok).toBe(true);
    expect(parseTaskInput({ title: 'x', dueDate: '2024-02-29' }).ok).toBe(true);
  });
  it('rejects a missing or long title', () => {
    expect(parseTaskInput({ title: ' ', dueDate: '2026-12-31' })).toEqual({ ok: false, error: 'Enter a title for the task.' });
    expect(parseTaskInput({ title: 'x'.repeat(201), dueDate: '2026-12-31' })).toEqual({ ok: false, error: 'A title can be at most 200 characters.' });
  });
  it('rejects dates that are malformed, not real, or out of range', () => {
    const msg = 'Due date must be a real date between 2000-01-01 and 2100-12-31.';
    for (const d of ['', '2026-1-5', '2026-02-30', '2025-02-29', '1999-12-31', '2101-01-01', 'tomorrow', '2026-13-01', undefined]) {
      expect(parseTaskInput({ title: 'x', dueDate: d })).toEqual({ ok: false, error: msg });
    }
  });
});

describe('noteCountLabel', () => {
  it('formats with thousands separators', () => {
    expect(noteCountLabel(0)).toBe('0 / 2,000');
    expect(noteCountLabel(1234)).toBe('1,234 / 2,000');
  });
});
