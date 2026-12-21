import { describe, expect, it } from 'vitest';
import { chartGeometry, compactMoney, EMPTY_MESSAGE, parseRange, RANGES, type ValuePoint } from './value-chart';

const size = { width: 600, height: 240, padding: 32 };
const pt = (date: string, marketValue: number, costBasis = marketValue / 2): ValuePoint => ({ date, marketValue, costBasis });
const days = (n: number, f: (i: number) => number, cost?: (i: number) => number): ValuePoint[] =>
  Array.from({ length: n }, (_, i) => pt(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), f(i), cost?.(i)));

describe('chartGeometry', () => {
  it('is empty for 0 points', () => {
    const g = chartGeometry([], size);
    expect(g.empty).toBe(true);
    expect(g.valuePath).toBe('');
    expect(g.yTicks).toEqual([]);
  });

  it('is empty for 1 point, with the first-snapshot sentence', () => {
    const g = chartGeometry([pt('2026-01-01', 100)], size);
    expect(g.empty).toBe(true);
    expect(EMPTY_MESSAGE).toBe('History starts after the first daily snapshot.');
  });

  it('draws a rising line inside the padded box, higher value = smaller y', () => {
    const g = chartGeometry(days(10, (i) => 1000 + i * 100), size);
    expect(g.empty).toBe(false);
    expect(g.valuePath.startsWith('M32 ')).toBe(true);
    expect(g.valuePath).not.toContain('NaN');
    const ys = [...g.valuePath.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => Number(m[2]));
    expect(ys[0]).toBeGreaterThan(ys[ys.length - 1]);
    for (const y of ys) { expect(y).toBeGreaterThanOrEqual(32); expect(y).toBeLessThanOrEqual(208); }
    const xs = [...g.valuePath.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => Number(m[1]));
    expect(xs[xs.length - 1]).toBe(568);
  });

  it('gives a flat series a band around the value, not a degenerate axis', () => {
    const g = chartGeometry(days(5, () => 1000).map((p) => ({ ...p, costBasis: 1000 })), size);
    expect(g.empty).toBe(false);
    const labels = g.yTicks.map((t) => t.label);
    expect(labels.length).toBeGreaterThanOrEqual(3);
    const ys = [...g.valuePath.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => Number(m[2]));
    expect(new Set(ys).size).toBe(1);
    expect(ys[0]).toBeGreaterThan(32);
    expect(ys[0]).toBeLessThan(208);
  });

  it('starts a new subpath where consecutive dates are more than 1 day apart', () => {
    const pts = [pt('2026-01-01', 100), pt('2026-01-02', 110), pt('2026-01-05', 120), pt('2026-01-06', 125)];
    const g = chartGeometry(pts, size);
    expect(g.valuePath.match(/M/g)).toHaveLength(2);
    expect(g.valuePath.match(/L/g)).toHaveLength(2);
    expect(chartGeometry([pt('2026-01-01', 1), pt('2026-01-02', 2), pt('2026-01-03', 3)], size).valuePath.match(/M/g)).toHaveLength(1);
  });

  it('keeps an isolated point between gaps visible', () => {
    const g = chartGeometry([pt('2026-01-01', 100), pt('2026-01-02', 101), pt('2026-01-10', 105), pt('2026-01-20', 110), pt('2026-01-21', 111)], size);
    expect(g.valuePath.match(/M/g)).toHaveLength(3);
  });

  it('uses rounded money labels, ascending from the bottom, with headroom', () => {
    const g = chartGeometry(days(30, (i) => 1_234_000 + i * 5_000, (i) => 1_220_000 + i * 5_000), size);
    for (const t of g.yTicks) expect(t.label).toMatch(/^\$\d+(\.\d+)?[KM]?$/);
    const top = g.yTicks[0];
    const bottom = g.yTicks[g.yTicks.length - 1];
    expect(top.y).toBeLessThan(bottom.y);
    expect(g.yTicks.map((t) => t.label)).toContain('$1.25M');
  });

  it('labels small values in dollars and thousands', () => {
    const g = chartGeometry(days(5, (i) => 400 + i * 50, (i) => 380 + i * 50), size);
    expect(g.yTicks.every((t) => /^\$\d+$/.test(t.label))).toBe(true);
    const k = chartGeometry(days(5, (i) => 40_000 + i * 10_000, (i) => 38_000 + i * 10_000), size);
    expect(k.yTicks.every((t) => /^\$\d+K$/.test(t.label))).toBe(true);
  });

  it('places x ticks from first to last date', () => {
    const g = chartGeometry(days(90, (i) => 1000 + i), size);
    expect(g.xTicks.length).toBeGreaterThanOrEqual(3);
    expect(g.xTicks[0].x).toBe(32);
    expect(g.xTicks[g.xTicks.length - 1].x).toBe(568);
    expect(g.xTicks[0].label).toBe('Jan 1');
  });
});

describe('parseRange', () => {
  it('maps the four ranges', () => {
    expect(parseRange('1M').days).toBe(30);
    expect(parseRange('3M').days).toBe(90);
    expect(parseRange('6M').days).toBe(180);
    expect(parseRange('1Y').days).toBe(365);
    expect(RANGES.map((r) => r.key)).toEqual(['1M', '3M', '6M', '1Y']);
  });
  it('defaults to 180 for anything else', () => {
    for (const v of [undefined, '', '2Y', '1m', ['1M', '3M'], '30']) expect(parseRange(v as never)).toEqual({ key: '6M', days: 180 });
  });
});

describe('chart axis labels', () => {
  const labels = (g: ReturnType<typeof chartGeometry>) => g.yTicks.map((t) => t.label);

  it('an all-zero portfolio keeps its axis at zero or above', () => {
    const g = chartGeometry(days(5, () => 0, () => 0), size);
    expect(labels(g).every((l) => !l.startsWith('−'))).toBe(true);
    expect(labels(g)).toContain('$0');
  });

  it('a $1M+ series with a small step has no duplicate labels', () => {
    const g = chartGeometry(days(10, (i) => 1_000_000 + i * 100, () => 1_000_000), size);
    const l = labels(g);
    expect(new Set(l).size).toBe(l.length);
  });

  it('compactMoney takes decimals from the tick step', () => {
    expect(compactMoney(1_250_000, 250_000)).toBe('$1.25M');
    expect(compactMoney(1_500_000, 500_000)).toBe('$1.5M');
    expect(compactMoney(2_000_000, 1_000_000)).toBe('$2M');
    expect(compactMoney(1_000_250, 250)).toBe('$1,000,250');
    expect(compactMoney(40_000)).toBe('$40K');
    expect(compactMoney(950)).toBe('$950');
  });
});
