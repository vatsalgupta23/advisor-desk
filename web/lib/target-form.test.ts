import { describe, expect, it } from 'vitest';
import { fillFromHoldings, rawTotal, parseTargetRows, tradeLabel, totalMessage, driftLabel, MAX_TARGET_ROWS } from './target-form';

const row = (ticker: string, targetPct: string) => ({ ticker, targetPct });

describe('parseTargetRows', () => {
  it('accepts rows that add up to 100 and uppercases tickers', () => {
    const r = parseTargetRows([row(' vti ', '60'), row('BND', '39.5'), row('brk.b', '0.5')]);
    expect(r).toEqual({
      ok: true,
      value: [
        { ticker: 'VTI', targetPct: 60 },
        { ticker: 'BND', targetPct: 39.5 },
        { ticker: 'BRK.B', targetPct: 0.5 },
      ],
    });
  });

  it('ignores fully blank rows', () => {
    expect(parseTargetRows([row('VTI', '100'), row('', ' ')]).ok).toBe(true);
  });

  it('reports a total that is not 100, naming the total', () => {
    const r = parseTargetRows([row('VTI', '60'), row('BND', '38.5')]);
    expect(r).toMatchObject({ ok: false, total: 98.5, errors: {} });
    expect(r.ok === false && r.message).toBe('Targets add up to 98.50%; they must add up to 100%.');
  });

  it('sums without floating-point drift', () => {
    expect(parseTargetRows([row('A', '33.33'), row('B', '33.33'), row('C', '33.34')]).ok).toBe(true);
    expect(parseTargetRows([row('A', '0.1'), row('B', '0.2'), row('C', '99.7')]).ok).toBe(true);
  });

  it('flags bad tickers, bad percentages, and missing halves per row', () => {
    const r = parseTargetRows([row('V1', '50'), row('BND', '0'), row('AGG', '100.5'), row('X', '12.345'), row('', '5'), row('QQQ', ''), row('SPY', 'abc')]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).map(Number)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(r.errors[0]).toMatch(/ticker/i);
    expect(r.errors[3]).toMatch(/2 decimal/i);
  });

  it('flags duplicate tickers in any case on the later row', () => {
    const r = parseTargetRows([row('vti', '50'), row('VTI', '50')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[1]).toBe('VTI appears twice.');
  });

  it('rejects an empty list and more than the row limit', () => {
    const empty = parseTargetRows([]);
    expect(empty.ok).toBe(false);
    const many = Array.from({ length: MAX_TARGET_ROWS + 1 }, (_, i) => row(`A${'B'.repeat(i % 5)}`, '1'));
    const r = parseTargetRows(many);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/at most 50/);
  });
});

describe('fillFromHoldings', () => {
  const sum = (rows: { targetPct: string }[]) => Math.round(rows.reduce((s, r) => s + Number(r.targetPct) * 100, 0));

  it('rounds to 2 decimals and puts the remainder on the largest row', () => {
    const { rows, truncated } = fillFromHoldings([
      { ticker: 'A', weightPct: 33.333 },
      { ticker: 'B', weightPct: 33.333 },
      { ticker: 'C', weightPct: 33.334 },
    ]);
    expect(truncated).toBe(false);
    expect(sum(rows)).toBe(10000);
    expect(rows.map((r) => r.ticker)).toEqual(['A', 'B', 'C']);
    expect(parseTargetRows(rows).ok).toBe(true);
  });

  it('adds a negative remainder when rounding went up', () => {
    const { rows } = fillFromHoldings([
      { ticker: 'A', weightPct: 50.005 },
      { ticker: 'B', weightPct: 49.995 },
    ]);
    expect(sum(rows)).toBe(10000);
    expect(parseTargetRows(rows).ok).toBe(true);
  });

  it('handles one holding and none', () => {
    expect(fillFromHoldings([{ ticker: 'A', weightPct: 99.99999 }]).rows).toEqual([{ ticker: 'A', targetPct: '100.00' }]);
    expect(fillFromHoldings([])).toEqual({ rows: [], truncated: false });
  });

  it('drops holdings that round to 0.00, including zero weight', () => {
    const { rows } = fillFromHoldings([
      { ticker: 'A', weightPct: 99.996 },
      { ticker: 'TINY', weightPct: 0.004 },
      { ticker: 'ZERO', weightPct: 0 },
    ]);
    expect(rows.map((r) => r.ticker)).toEqual(['A']);
    expect(rows[0].targetPct).toBe('100.00');
    expect(parseTargetRows(rows).ok).toBe(true);
  });

  it('returns nothing when every weight rounds to zero', () => {
    expect(fillFromHoldings([{ ticker: 'Z', weightPct: 0 }])).toEqual({ rows: [], truncated: false });
  });

  it('keeps the 50 largest of 55 holdings and still sums to 100', () => {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const positions = Array.from({ length: 55 }, (_, i) => ({
      ticker: letters[Math.floor(i / 26)] + letters[i % 26],
      weightPct: 100 / 55 + (i === 7 ? 0.5 : 0),
    }));
    const { rows, truncated } = fillFromHoldings(positions);
    expect(truncated).toBe(true);
    expect(rows).toHaveLength(50);
    expect(rows.map((r) => r.ticker)).toContain(positions[7].ticker);
    expect(sum(rows)).toBe(10000);
    expect(parseTargetRows(rows).ok).toBe(true);
    // Weights are scaled by 100 / (sum of the kept weights); only rounding is left over.
    const keptSum = positions.filter((p) => rows.some((r) => r.ticker === p.ticker)).reduce((t, p) => t + p.weightPct, 0);
    for (const r of rows) {
      const scaled = (positions.find((p) => p.ticker === r.ticker)!.weightPct * 100) / keptSum;
      expect(Number(r.targetPct) - scaled).toBeLessThanOrEqual(0.5);
    }
  });
});

describe('rawTotal', () => {
  it('sums every numeric row, valid or not, and is null with none', () => {
    expect(rawTotal([row('A', '60'), row('', '12.345'), row('B', 'x'), row('C', '')])).toBeCloseTo(72.345);
    expect(rawTotal([row('A', ''), row('B', 'x')])).toBeNull();
  });
});

describe('copy helpers', () => {
  it('formats the live total', () => {
    expect(totalMessage(98.5)).toBe('Total 98.50 % — must be 100 %');
    expect(totalMessage(100)).toBe('Total 100.00 %');
  });

  it('formats trade labels', () => {
    expect(tradeLabel({ action: 'BUY', tradeShares: 12, tradeValue: 3410 })).toBe('Buy 12 shares · $3,410');
    expect(tradeLabel({ action: 'BUY', tradeShares: 1, tradeValue: 100 })).toBe('Buy 1 share · $100');
    expect(tradeLabel({ action: 'SELL', tradeShares: 30, tradeValue: -3000 })).toBe('Sell 30 shares · $3,000');
    expect(tradeLabel({ action: 'SELL', tradeShares: 2.5, tradeValue: -250 })).toBe('Sell 2.5 shares · $250');
    expect(tradeLabel({ action: 'HOLD', tradeShares: 0, tradeValue: 0 })).toBe('Hold');
  });

  it('formats drift with a real sign', () => {
    expect(driftLabel(4.2)).toBe('+4.2 pts');
    expect(driftLabel(-3.14)).toBe('−3.1 pts');
    expect(driftLabel(0)).toBe('0.0 pts');
  });
});
