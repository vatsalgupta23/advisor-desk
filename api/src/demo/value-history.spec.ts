import { generateValueHistory, hashSeed, mulberry32 } from './value-history';

const base = { seed: hashSeed('margaret.chen@example.com'), today: '2026-12-21', days: 365, endMarketValue: 250_000.55, costBasis: 200_000 };

describe('generateValueHistory', () => {
  it('returns 365 consecutive calendar days, oldest first, ending today', () => {
    const h = generateValueHistory(base);
    expect(h).toHaveLength(365);
    expect(h[0].date).toBe('2025-12-22');
    expect(h[364].date).toBe('2026-12-21');
    for (let i = 1; i < h.length; i++) {
      const gap = (Date.parse(h[i].date) - Date.parse(h[i - 1].date)) / 86_400_000;
      expect(gap).toBe(1);
    }
  });

  it('ends at exactly the target value and keeps cost basis constant', () => {
    const h = generateValueHistory(base);
    expect(h[364].marketValue).toBe(250_000.55);
    expect(new Set(h.map((p) => p.costBasis))).toEqual(new Set([200_000]));
  });

  it('is deterministic for a seed and differs between seeds', () => {
    expect(generateValueHistory(base)).toEqual(generateValueHistory(base));
    expect(generateValueHistory({ ...base, seed: hashSeed('other') })).not.toEqual(generateValueHistory(base));
  });

  it('never moves more than 1.2% a day and stays positive', () => {
    const h = generateValueHistory(base);
    for (let i = 1; i < h.length; i++) {
      const move = Math.abs(h[i].marketValue / h[i - 1].marketValue - 1);
      expect(move).toBeLessThanOrEqual(0.0121);
      expect(h[i].marketValue).toBeGreaterThan(0);
    }
  });

  it('handles an empty portfolio', () => {
    const h = generateValueHistory({ ...base, endMarketValue: 0, costBasis: 0 });
    expect(h.every((p) => p.marketValue === 0 && p.costBasis === 0)).toBe(true);
  });
});

describe('mulberry32', () => {
  it('repeats for the same seed and stays in [0, 1)', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    for (let i = 0; i < 50; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});
