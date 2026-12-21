/**
 * Pure rebalancing arithmetic: no database, no prices fetched here.
 *
 *   drift        = current weight - target weight           (percentage points)
 *   trade value  = target value - current value             (positive = buy)
 *   trade shares = whole shares, rounded toward zero, of |trade value| / price
 *
 * Holdings missing from the target have a target of 0 and are sold in full.
 */

export interface RebalancePosition {
  ticker: string;
  shares: number;
  price: number;
  marketValue: number;
}

export interface RebalanceTarget {
  ticker: string;
  targetPct: number;
}

export type RebalanceAction = 'BUY' | 'SELL' | 'HOLD';

export interface RebalanceRow {
  ticker: string;
  currentPct: number;
  targetPct: number;
  driftPct: number;
  tradeValue: number;
  tradeShares: number;
  action: RebalanceAction;
}

export interface RebalanceResult {
  totalValue: number;
  maxDriftPct: number;
  rows: RebalanceRow[];
}

/** Drift smaller than this many percentage points is left alone. */
export const HOLD_BAND_PCT = 0.5;

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
/** Avoids -0 in output. */
const clean = (n: number): number => (n === 0 ? 0 : n);

export function rebalance(
  positions: RebalancePosition[],
  targets: RebalanceTarget[],
  prices: Map<string, number>,
): RebalanceResult {
  const held = new Map(positions.map((p) => [p.ticker.toUpperCase(), p]));
  const wanted = new Map(targets.map((t) => [t.ticker.toUpperCase(), t.targetPct]));
  const totalValue = positions.reduce((sum, p) => sum + p.marketValue, 0);
  const tickers = [...new Set([...held.keys(), ...wanted.keys()])];

  const rows = tickers.map((ticker): RebalanceRow => {
    const position = held.get(ticker);
    const currentValue = position?.marketValue ?? 0;
    const targetPct = wanted.get(ticker) ?? 0;
    const price = position?.price ?? prices.get(ticker) ?? 0;

    const currentPct = totalValue > 0 ? (currentValue / totalValue) * 100 : 0;
    const driftPct = currentPct - targetPct;
    const tradeValue = (totalValue * targetPct) / 100 - currentValue;

    let tradeShares = 0;
    let action: RebalanceAction = 'HOLD';
    if (totalValue > 0 && Math.abs(driftPct) >= HOLD_BAND_PCT && price > 0) {
      const fullSell = !wanted.has(ticker) && position !== undefined;
      const shares = fullSell ? position.shares : Math.trunc(Math.abs(tradeValue) / price);
      if (shares >= 1 || (fullSell && shares > 0)) {
        tradeShares = shares;
        action = tradeValue > 0 ? 'BUY' : 'SELL';
      }
    }

    return {
      ticker,
      currentPct: round2(currentPct),
      targetPct: round2(targetPct),
      driftPct: clean(round2(driftPct)),
      tradeValue: clean(round2(tradeValue)),
      tradeShares,
      action,
    };
  });

  rows.sort((a, b) => Math.abs(b.tradeValue) - Math.abs(a.tradeValue));
  const maxDriftPct =
    totalValue > 0 ? round2(Math.max(0, ...tickers.map((t) => Math.abs(rowDrift(t, held, wanted, totalValue))))) : 0;

  return { totalValue: round2(totalValue), maxDriftPct, rows };
}

function rowDrift(
  ticker: string,
  held: Map<string, RebalancePosition>,
  wanted: Map<string, number>,
  totalValue: number,
): number {
  return ((held.get(ticker)?.marketValue ?? 0) / totalValue) * 100 - (wanted.get(ticker) ?? 0);
}
