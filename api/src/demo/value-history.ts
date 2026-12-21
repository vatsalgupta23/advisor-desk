/** Deterministic fake portfolio history for the demo accounts. Pure, so it can be unit-tested. */

export interface HistoryPoint {
  date: string; // YYYY-MM-DD (UTC)
  marketValue: number;
  costBasis: number;
}

/** Small seeded PRNG: the same seed always gives the same sequence in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable 32-bit seed from a string (FNV-1a). */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const MAX_DAILY_MOVE = 0.012; // +/- 1.2 % per day
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * `days` calendar days ending on `today` (oldest first). Walks backwards from today's value with a
 * seeded random daily change of at most 1.2 %, so the last point equals `endMarketValue` exactly.
 * Cost basis stays constant.
 */
export function generateValueHistory(opts: {
  seed: number;
  today: string;
  days: number;
  endMarketValue: number;
  costBasis: number;
}): HistoryPoint[] {
  const { seed, today, days, endMarketValue, costBasis } = opts;
  const rand = mulberry32(seed);
  const end = new Date(`${today}T00:00:00Z`);
  const points: HistoryPoint[] = [];
  let value = endMarketValue;
  for (let i = 0; i < days; i++) {
    const d = new Date(end);
    d.setUTCDate(d.getUTCDate() - i);
    points.push({
      date: d.toISOString().slice(0, 10),
      marketValue: i === 0 ? round2(endMarketValue) : round2(value),
      costBasis: round2(costBasis),
    });
    const change = (rand() * 2 - 1) * MAX_DAILY_MOVE; // today's value = yesterday's * (1 + change)
    value = value / (1 + change);
  }
  return points.reverse();
}
