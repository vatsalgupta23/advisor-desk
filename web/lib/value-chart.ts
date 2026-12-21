export interface ValuePoint {
  /** Calendar date, YYYY-MM-DD (UTC). */
  date: string;
  marketValue: number;
  costBasis: number;
}

export const EMPTY_MESSAGE = 'History starts after the first daily snapshot.';

export const RANGES = [
  { key: '1M', days: 30, label: '1M' },
  { key: '3M', days: 90, label: '3M' },
  { key: '6M', days: 180, label: '6M' },
  { key: '1Y', days: 365, label: '1Y' },
] as const;
export type RangeKey = (typeof RANGES)[number]['key'];
const DEFAULT_RANGE = RANGES[2];

/** Reads the `?range=` search param; anything unknown falls back to 6M (180 days). */
export function parseRange(raw: string | string[] | undefined): { key: RangeKey; days: number } {
  const hit = typeof raw === 'string' ? RANGES.find((r) => r.key === raw) : undefined;
  const r = hit ?? DEFAULT_RANGE;
  return { key: r.key, days: r.days };
}

/** `left` overrides `padding` on the left edge, where the value labels sit. */
export interface ChartSize { width: number; height: number; padding: number; left?: number }
export interface ChartGeometry {
  valuePath: string;
  costPath: string;
  yTicks: { y: number; label: string }[];
  xTicks: { x: number; label: string }[];
  empty: boolean;
}

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const round2 = (n: number) => Number(n.toFixed(2));

/** Decimals (0 to 2) that show `stepInUnit` exactly, or null when it needs more than 2. */
function decimalsFor(stepInUnit: number): number | null {
  for (let d = 0; d <= 2; d++) {
    const scaled = stepInUnit * 10 ** d;
    if (Math.abs(scaled - Math.round(scaled)) < 1e-9) return d;
  }
  return null;
}

/**
 * "$950", "$40K", "$1.25M". With the axis `step`, the decimals are the ones the step needs, so two
 * ticks never print the same label; a step too fine for the unit prints whole dollars instead.
 */
export function compactMoney(n: number, step?: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  const full = () =>
    `${sign}$${a.toLocaleString('en-US', { maximumFractionDigits: step !== undefined && step < 1 ? 2 : 0 })}`;
  const unit = a >= 1_000_000 ? 1_000_000 : a >= 1_000 ? 1_000 : 1;
  if (unit === 1) return full();
  const suffix = unit === 1_000_000 ? 'M' : 'K';
  let decimals = 2;
  if (step !== undefined) {
    const needed = decimalsFor(step / unit);
    if (needed === null) return full();
    decimals = needed;
  }
  return `${sign}$${Number((a / unit).toFixed(decimals))}${suffix}`;
}

function niceStep(rough: number): number {
  const exp = Math.floor(Math.log10(rough));
  const f = rough / 10 ** exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * 10 ** exp;
}

/** Rounded axis bounds with at least 1 % headroom; a flat series gets a ±5 % band. */
function niceDomain(min: number, max: number): { lo: number; hi: number; step: number } {
  const originalMin = min;
  if (max - min < 1e-9) {
    const band = Math.max(Math.abs(max) * 0.05, 1);
    min = max - band;
    max = max + band;
  } else {
    const head = (max - min) * 0.01;
    min -= head;
    max += head;
  }
  const step = niceStep((max - min) / 4);
  let lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  if (lo < 0 && originalMin >= 0) lo = 0;
  return { lo, hi, step };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function shortDate(day: number, withYear: boolean) {
  const d = new Date(day * DAY_MS);
  return withYear ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function chartGeometry(points: ValuePoint[], size: ChartSize): ChartGeometry {
  const none: ChartGeometry = { valuePath: '', costPath: '', yTicks: [], xTicks: [], empty: true };
  if (points.length < 2) return none;

  const { width, height, padding } = size;
  const left = size.left ?? padding;
  const right = width - padding;
  const top = padding;
  const bottom = height - padding;

  const d0 = dayNumber(points[0].date);
  const span = Math.max(dayNumber(points[points.length - 1].date) - d0, 1);
  const xOf = (day: number) => round2(left + ((day - d0) / span) * (right - left));

  const values = points.flatMap((p) => [p.marketValue, p.costBasis]);
  const { lo, hi, step } = niceDomain(Math.min(...values), Math.max(...values));
  const yOf = (v: number) => round2(bottom - ((v - lo) / (hi - lo)) * (bottom - top));

  const pathFor = (pick: (p: ValuePoint) => number) => {
    const segs: string[][] = [];
    let prevDay = Number.NEGATIVE_INFINITY;
    for (const p of points) {
      const day = dayNumber(p.date);
      const cmd = `${xOf(day)} ${yOf(pick(p))}`;
      if (day - prevDay > 1) segs.push([`M${cmd}`]);
      else segs[segs.length - 1].push(`L${cmd}`);
      prevDay = day;
    }
    // A lone day between gaps still shows as a dot (with round line caps).
    return segs.map((s) => (s.length === 1 ? `${s[0]}L${s[0].slice(1)}` : s.join(''))).join('');
  };

  const yTicks: { y: number; label: string }[] = [];
  const n = Math.round((hi - lo) / step);
  for (let i = n; i >= 0; i--) {
    yTicks.push({ y: yOf(lo + i * step), label: compactMoney(lo + i * step, step) });
  }

  const withYear = span > 120;
  const tickCount = span >= 3 ? 4 : 2;
  const xTicks: { x: number; label: string }[] = [];
  for (let i = 0; i < tickCount; i++) {
    const day = d0 + Math.round((span * i) / (tickCount - 1));
    xTicks.push({ x: xOf(day), label: shortDate(day, withYear) });
  }

  return {
    valuePath: pathFor((p) => p.marketValue),
    costPath: pathFor((p) => p.costBasis),
    yTicks,
    xTicks,
    empty: false,
  };
}
