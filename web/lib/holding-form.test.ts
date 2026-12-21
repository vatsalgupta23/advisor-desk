import { describe, expect, it } from 'vitest';
import { parseHoldingEdit, undoToastCopy, validateRestore } from '@/lib/holding-form';

const ID = '123e4567-e89b-42d3-a456-426614174000';
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const edit = (o: Record<string, string> = {}) => parseHoldingEdit(form({ holdingId: ID, shares: '10', costBasisPerShare: '25.5', ...o }));

describe('parseHoldingEdit', () => {
  it('accepts valid input', () => {
    expect(edit()).toEqual({ ok: true, value: { id: ID, shares: 10, costBasisPerShare: 25.5 } });
  });
  it.each([
    ['empty shares', { shares: '' }],
    ['zero shares', { shares: '0' }],
    ['negative shares', { shares: '-1' }],
    ['huge shares', { shares: '1e13' }],
    ['non-numeric shares', { shares: 'abc' }],
    ['empty cost', { costBasisPerShare: '' }],
    ['zero cost', { costBasisPerShare: '0' }],
    ['negative cost', { costBasisPerShare: '-3' }],
    ['huge cost', { costBasisPerShare: '1e13' }],
    ['hex shares', { shares: '0x10' }],
    ['non-UUID id', { holdingId: 'nope' }],
  ])('rejects %s', (_n, o) => {
    expect(edit(o).ok).toBe(false);
  });
  it('accepts exponent and padded decimals', () => {
    expect(edit({ shares: '1e3' })).toMatchObject({ ok: true, value: { shares: 1000 } });
    expect(edit({ shares: ' 5 ' })).toMatchObject({ ok: true, value: { shares: 5 } });
    expect(edit({ costBasisPerShare: '123.4567' })).toMatchObject({ ok: true, value: { costBasisPerShare: 123.4567 } });
  });
  it('accepts the upper limit', () => {
    expect(edit({ shares: '1e12' }).ok).toBe(true);
  });
  it('rejects a missing id', () => {
    expect(parseHoldingEdit(form({ shares: '1', costBasisPerShare: '1' })).ok).toBe(false);
  });
});

describe('validateRestore', () => {
  const ok = { clientId: ID, ticker: 'BRK.B', shares: 5, costBasisPerShare: 10 };
  it('accepts valid input', () => expect(validateRestore(ok)).toBeNull());
  it.each([
    { clientId: 'x' },
    { ticker: 'AAPL1' },
    { ticker: '' },
    { shares: 0 },
    { shares: 1e13 },
    { costBasisPerShare: -1 },
    { costBasisPerShare: NaN },
  ])('rejects %j', (o) => expect(validateRestore({ ...ok, ...o })).not.toBeNull());
});

describe('undoToastCopy', () => {
  it('words the removal and names the Undo action', () => {
    expect(undoToastCopy('AAPL', 10)).toEqual({ message: 'Removed 10 shares of AAPL.', actionLabel: 'Undo' });
  });
  it('uses the singular for one share and a formatter', () => {
    expect(undoToastCopy('VTI', 1).message).toBe('Removed 1 share of VTI.');
    expect(undoToastCopy('VTI', 1500, (n) => n.toLocaleString('en-US')).message).toBe('Removed 1,500 shares of VTI.');
  });
});
