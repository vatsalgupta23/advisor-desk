import { calculateFounder, wholeMonthsBetween, type FounderResult } from './founder-calc';
import type { FounderProfile } from './queries';

export interface WhatIfOverrides {
  fairValuePerShare: number;
  monthlyBurn: number;
  asOf: string; // YYYY-MM-DD
}

function parseDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Same UTC month arithmetic as the founder calc. */
export function monthOffsetToDate(startIso: string, months: number): string {
  const d = parseDate(startIso);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function whatIf(profile: FounderProfile, liquidValue: number, overrides: WhatIfOverrides): FounderResult {
  return calculateFounder(
    {
      totalShares: profile.totalShares,
      fairValuePerShare: overrides.fairValuePerShare,
      vestingStartDate: profile.vestingStartDate,
      cliffMonths: profile.cliffMonths,
      vestingMonths: profile.vestingMonths,
      filed83b: profile.filed83b,
      companyCash: profile.companyCash,
      monthlyBurn: overrides.monthlyBurn,
    },
    liquidValue,
    parseDate(overrides.asOf),
  );
}

interface Range {
  min: number;
  max: number;
  step: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function sliderRanges(profile: FounderProfile): { fairValue: Range; burn: Range; months: { min: 0; max: number } } {
  const fv = profile.fairValuePerShare;
  return {
    fairValue: fv > 0 ? { min: 0, max: round2(fv * 3), step: Math.max(0.01, round2(fv / 100)) } : { min: 0, max: 10, step: 0.01 },
    burn: { min: 0, max: profile.monthlyBurn > 0 ? profile.monthlyBurn * 3 : 100_000, step: 1000 },
    months: { min: 0, max: profile.vestingMonths + 12 },
  };
}

/** Whole months from vesting start to `now`, clamped to the as-of slider's range. */
export function todayOffset(profile: FounderProfile, now: Date): number {
  const months = wholeMonthsBetween(parseDate(profile.vestingStartDate), now);
  return Math.min(Math.max(0, months), profile.vestingMonths + 12);
}
