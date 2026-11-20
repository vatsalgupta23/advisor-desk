import { calculateFounder, FounderInput, vestedShares, wholeMonthsBetween } from './founder.calc';

const base: FounderInput = {
  totalShares: 4_800_000,
  fairValuePerShare: 0.5,
  vestingStartDate: '2025-01-15',
  cliffMonths: 12,
  vestingMonths: 48,
  filed83b: true,
  companyCash: 300_000,
  monthlyBurn: 25_000,
};
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('wholeMonthsBetween', () => {
  it('only counts a month once its day is reached', () => {
    expect(wholeMonthsBetween(d('2025-01-15'), d('2025-02-14'))).toBe(0);
    expect(wholeMonthsBetween(d('2025-01-15'), d('2025-02-15'))).toBe(1);
  });
});

describe('vestedShares', () => {
  it('vests nothing before the cliff', () => {
    expect(vestedShares(base, d('2026-01-14'))).toBe(0);
  });
  it('vests 12/48 at the cliff', () => {
    expect(vestedShares(base, d('2026-01-15'))).toBe(1_200_000);
  });
  it('vests monthly after the cliff', () => {
    expect(vestedShares(base, d('2026-07-15'))).toBe(1_800_000); // 18 months
  });
  it('caps at 100%', () => {
    expect(vestedShares(base, d('2035-01-01'))).toBe(4_800_000);
  });
});

describe('calculateFounder', () => {
  it('computes runway and concentration', () => {
    const r = calculateFounder(base, 10_000, d('2026-07-15'));
    expect(r.runwayMonths).toBe(12);
    expect(r.vestedValue).toBe(900_000);
    expect(r.companyConcentrationPct).toBe(98.9);
    expect(r.alerts.some((a) => a.message.includes('wealth is in one private company'))).toBe(true);
  });

  it('flags an open 83(b) window as critical', () => {
    const r = calculateFounder({ ...base, filed83b: false, vestingStartDate: '2026-10-20' }, 0, d('2026-10-28'));
    expect(r.alerts[0]).toEqual({ level: 'CRITICAL', message: expect.stringContaining('closes in 22 days') });
  });

  it('warns when runway is under 6 months', () => {
    const r = calculateFounder({ ...base, companyCash: 100_000 }, 0, d('2026-07-15'));
    expect(r.runwayMonths).toBe(4);
    expect(r.alerts.some((a) => a.level === 'WARNING' && a.message.includes('runway'))).toBe(true);
  });

  it('returns null runway when the company is not burning cash', () => {
    expect(calculateFounder({ ...base, monthlyBurn: 0 }, 0, d('2026-07-15')).runwayMonths).toBeNull();
  });
});
