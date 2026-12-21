import { describe, expect, it } from 'vitest';
import { calculateFounder } from './founder-calc';
import type { FounderProfile } from './queries';
import { monthOffsetToDate, sliderRanges, todayOffset, whatIf } from './what-if';

const base = {
  companyName: 'Acme',
  totalShares: 4_000_000,
  fairValuePerShare: 0.85,
  vestingStartDate: '2025-06-01',
  cliffMonths: 12,
  vestingMonths: 48,
  filed83b: true,
  companyCash: 1_800_000,
  monthlyBurn: 150_000,
};
const profile = { ...base, metrics: {} } as unknown as FounderProfile;
const LIQUID = 250_000;
const asOf = '2026-12-01'; // 18 whole months after the start

const run = (o: Partial<{ fairValuePerShare: number; monthlyBurn: number; asOf: string }>, p = profile, liquid = LIQUID) =>
  whatIf(p, liquid, { fairValuePerShare: p.fairValuePerShare, monthlyBurn: p.monthlyBurn, asOf, ...o });

describe('whatIf', () => {
  it('matches hand-computed figures for a fixed profile', () => {
    const r = run({});
    expect(r.vestedShares).toBe(1_500_000);
    expect(r.vestedPct).toBe(37.5);
    expect(r.vestedValue).toBe(1_275_000);
    expect(r.unvestedValue).toBe(2_125_000);
    expect(r.runwayMonths).toBe(12);
    expect(r.companyConcentrationPct).toBe(83.61);
  });

  it('equals calculateFounder with the profile’s own values', () => {
    const direct = calculateFounder(base, LIQUID, new Date(Date.UTC(2026, 11, 1)));
    expect(run({})).toEqual(direct);
  });

  it('burn 0 means not burning cash', () => expect(run({ monthlyBurn: 0 }).runwayMonths).toBeNull());

  it('fair value 0 gives no vested value and no concentration', () => {
    const r = run({ fairValuePerShare: 0 });
    expect(r.vestedValue).toBe(0);
    expect(r.companyConcentrationPct).toBe(0);
    expect(Number.isFinite(r.vestedPct)).toBe(true);
  });

  it('fair value 0 with no liquid wealth has no NaN', () => {
    const r = run({ fairValuePerShare: 0 }, profile, 0);
    expect(r.companyConcentrationPct).toBe(0);
  });

  it('before the cliff nothing has vested', () => {
    expect(run({ asOf: monthOffsetToDate(profile.vestingStartDate, 6) }).vestedShares).toBe(0);
  });

  it('after full vesting everything has vested', () => {
    const r = run({ asOf: monthOffsetToDate(profile.vestingStartDate, 60) });
    expect(r.vestedShares).toBe(4_000_000);
    expect(r.unvestedShares).toBe(0);
  });

  it('no holdings and vested value means 100% concentration', () => {
    expect(run({}, profile, 0).companyConcentrationPct).toBe(100);
  });
});

describe('monthOffsetToDate / todayOffset', () => {
  it('adds whole months to the start date', () => {
    expect(monthOffsetToDate('2025-06-01', 0)).toBe('2025-06-01');
    expect(monthOffsetToDate('2025-06-01', 18)).toBe('2026-12-01');
  });
  it('counts whole months to today and clamps to the slider range', () => {
    expect(todayOffset(profile, new Date(Date.UTC(2026, 11, 21)))).toBe(18);
    expect(todayOffset(profile, new Date(Date.UTC(2024, 0, 1)))).toBe(0);
    expect(todayOffset(profile, new Date(Date.UTC(2040, 0, 1)))).toBe(60);
  });
});

describe('sliderRanges', () => {
  it('scales from the current values', () => {
    const r = sliderRanges(profile);
    expect(r.fairValue).toEqual({ min: 0, max: 2.55, step: 0.01 });
    expect(r.burn).toEqual({ min: 0, max: 450_000, step: 1000 });
    expect(r.months).toEqual({ min: 0, max: 60 });
  });
  it('uses a fixed fair-value range at 0 and a fixed burn range at 0', () => {
    const r = sliderRanges({ ...profile, fairValuePerShare: 0, monthlyBurn: 0 });
    expect(r.fairValue).toEqual({ min: 0, max: 10, step: 0.01 });
    expect(r.burn.max).toBe(100_000);
  });
  it('uses a finer burn step for small burns and 1 000 from 100 000 up', () => {
    expect(sliderRanges({ ...profile, monthlyBurn: 500 }).burn).toEqual({ min: 0, max: 1500, step: 15 });
    expect(sliderRanges({ ...profile, monthlyBurn: 1 }).burn.step).toBe(1);
    expect(sliderRanges({ ...profile, monthlyBurn: 33_400 }).burn.step).toBe(1000);
  });
  it('never uses a step below a cent', () => {
    expect(sliderRanges({ ...profile, fairValuePerShare: 0.5 }).fairValue.step).toBe(0.01);
    expect(sliderRanges({ ...profile, fairValuePerShare: 20 }).fairValue.step).toBe(0.2);
  });
});
