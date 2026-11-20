/**
 * Pure portfolio math: no database, no HTTP. Easy to unit test and easy to explain.
 *
 *   market value     = shares x current price
 *   cost basis       = shares x price paid
 *   unrealized gain  = market value - cost basis   (gain on paper, not yet sold)
 *   weight           = this position's value / total portfolio value
 */

export interface PositionInput {
  ticker: string;
  shares: number;
  costBasisPerShare: number;
  price: number;
}

export interface PositionResult extends PositionInput {
  marketValue: number;
  costBasis: number;
  unrealizedGain: number;
  unrealizedGainPct: number;
  weightPct: number;
}

/**
 * Broad index funds and bond funds hold hundreds of companies, so a big weight in one
 * of them is not concentration risk. A real system would get this from the data provider.
 */
export const DIVERSIFIED_FUNDS = new Set(['VTI', 'VOO', 'SPY', 'IVV', 'VXUS', 'BND', 'AGG', 'VT', 'QQQ']);

export interface PortfolioResult {
  totalMarketValue: number;
  totalCostBasis: number;
  unrealizedGain: number;
  unrealizedGainPct: number;
  /** Weight of the single biggest position. Over ~25% is usually worth a conversation. */
  largestPositionPct: number;
  /** Biggest single-company position (funds excluded), or null if there are none. */
  largestStock: { ticker: string; weightPct: number } | null;
  positions: PositionResult[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (part: number, whole: number) => (whole === 0 ? 0 : round2((part / whole) * 100));

export function calculatePortfolio(inputs: PositionInput[]): PortfolioResult {
  const totalMarketValue = inputs.reduce((sum, p) => sum + p.shares * p.price, 0);
  const totalCostBasis = inputs.reduce((sum, p) => sum + p.shares * p.costBasisPerShare, 0);

  const positions = inputs
    .map((p) => {
      const marketValue = p.shares * p.price;
      const costBasis = p.shares * p.costBasisPerShare;
      return {
        ...p,
        marketValue: round2(marketValue),
        costBasis: round2(costBasis),
        unrealizedGain: round2(marketValue - costBasis),
        unrealizedGainPct: pct(marketValue - costBasis, costBasis),
        weightPct: pct(marketValue, totalMarketValue),
      };
    })
    .sort((a, b) => b.marketValue - a.marketValue); // biggest first: what advisors scan for

  return {
    totalMarketValue: round2(totalMarketValue),
    totalCostBasis: round2(totalCostBasis),
    unrealizedGain: round2(totalMarketValue - totalCostBasis),
    unrealizedGainPct: pct(totalMarketValue - totalCostBasis, totalCostBasis),
    largestPositionPct: positions[0]?.weightPct ?? 0,
    largestStock: (() => {
      const stock = positions.find((p) => !DIVERSIFIED_FUNDS.has(p.ticker));
      return stock ? { ticker: stock.ticker, weightPct: stock.weightPct } : null;
    })(),
    positions,
  };
}
