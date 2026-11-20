/**
 * Pure founder math. Standard startup vesting:
 *   - nothing vests before the cliff (usually 12 months)
 *   - at the cliff, everything earned so far vests at once
 *   - after that, shares vest monthly until fully vested (usually 48 months)
 *
 * Alerts are prompts for the ADVISOR to review with the client and their tax
 * professional. They are not advice.
 */

export interface FounderInput {
  totalShares: number;
  fairValuePerShare: number;
  vestingStartDate: string; // YYYY-MM-DD
  cliffMonths: number;
  vestingMonths: number;
  filed83b: boolean;
  companyCash: number;
  monthlyBurn: number;
}

export type AlertLevel = 'INFO' | 'WARNING' | 'CRITICAL';
export interface FounderAlert {
  level: AlertLevel;
  message: string;
}

export interface FounderResult {
  vestedShares: number;
  unvestedShares: number;
  vestedPct: number;
  vestedValue: number;
  unvestedValue: number;
  cliffDate: string;
  fullyVestedDate: string;
  runwayMonths: number | null; // null = not burning cash
  /** Share of the founder's total wealth that is their own company's stock. */
  companyConcentrationPct: number;
  alerts: FounderAlert[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;

function parseDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
const toIso = (d: Date) => d.toISOString().slice(0, 10);

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

/** Whole months between two dates (counts a month only once its day is reached). */
export function wholeMonthsBetween(start: Date, end: Date): number {
  let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth());
  if (end.getUTCDate() < start.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

export function vestedShares(input: FounderInput, asOf: Date): number {
  const months = wholeMonthsBetween(parseDate(input.vestingStartDate), asOf);
  if (months < input.cliffMonths) return 0;
  if (months >= input.vestingMonths) return input.totalShares;
  return Math.floor((input.totalShares * months) / input.vestingMonths);
}

export function calculateFounder(input: FounderInput, liquidPortfolioValue: number, asOf: Date): FounderResult {
  const start = parseDate(input.vestingStartDate);
  const cliffDate = addMonths(start, input.cliffMonths);
  const fullyVestedDate = addMonths(start, input.vestingMonths);

  const vested = vestedShares(input, asOf);
  const unvested = input.totalShares - vested;
  const vestedValue = vested * input.fairValuePerShare;
  const runwayMonths = input.monthlyBurn > 0 ? round2(input.companyCash / input.monthlyBurn) : null;
  const totalWealth = vestedValue + liquidPortfolioValue;
  const companyConcentrationPct = totalWealth === 0 ? 0 : round2((vestedValue / totalWealth) * 100);

  const alerts: FounderAlert[] = [];

  // 83(b): the IRS window is 30 days from the grant. Use vesting start as the grant date here.
  const deadline83b = new Date(start.getTime() + 30 * DAY_MS);
  const daysTo83b = Math.ceil((deadline83b.getTime() - asOf.getTime()) / DAY_MS);
  if (!input.filed83b && daysTo83b >= 0) {
    alerts.push({ level: 'CRITICAL', message: `83(b) election not filed; window closes in ${daysTo83b} days (${toIso(deadline83b)}).` });
  } else if (!input.filed83b) {
    alerts.push({ level: 'INFO', message: '83(b) not on file and the 30-day window has passed. Confirm tax treatment with the client\'s CPA.' });
  }

  if (runwayMonths !== null && runwayMonths < 6) {
    alerts.push({ level: 'WARNING', message: `Company runway is ${runwayMonths} months. Review the founder's personal cash reserve.` });
  }

  const daysToCliff = Math.ceil((cliffDate.getTime() - asOf.getTime()) / DAY_MS);
  if (daysToCliff > 0 && daysToCliff <= 60) {
    alerts.push({ level: 'INFO', message: `Cliff in ${daysToCliff} days (${toIso(cliffDate)}): ${Math.floor((input.totalShares * input.cliffMonths) / input.vestingMonths).toLocaleString('en-US')} shares vest at once.` });
  }

  if (companyConcentrationPct >= 80 && vestedValue > 0) {
    alerts.push({ level: 'WARNING', message: `${Math.round(companyConcentrationPct)}% of wealth is in one private company. Discuss diversification as liquidity allows.` });
  }

  return {
    vestedShares: vested,
    unvestedShares: unvested,
    vestedPct: round2((vested / input.totalShares) * 100),
    vestedValue: round2(vestedValue),
    unvestedValue: round2(unvested * input.fairValuePerShare),
    cliffDate: toIso(cliffDate),
    fullyVestedDate: toIso(fullyVestedDate),
    runwayMonths,
    companyConcentrationPct,
    alerts,
  };
}
