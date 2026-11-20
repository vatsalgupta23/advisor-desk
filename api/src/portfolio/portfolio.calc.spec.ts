import { calculatePortfolio } from './portfolio.calc';

describe('calculatePortfolio', () => {
  it('computes value, gain and weights', () => {
    const result = calculatePortfolio([
      { ticker: 'AAPL', shares: 10, costBasisPerShare: 100, price: 150 }, // 1500 value, +500
      { ticker: 'BND', shares: 50, costBasisPerShare: 80, price: 70 }, //   3500 value, -500
    ]);

    expect(result.totalMarketValue).toBe(5000);
    expect(result.totalCostBasis).toBe(5000);
    expect(result.unrealizedGain).toBe(0);

    // Sorted biggest first
    expect(result.positions.map((p) => p.ticker)).toEqual(['BND', 'AAPL']);
    expect(result.positions[0].weightPct).toBe(70);
    expect(result.positions[1].unrealizedGainPct).toBe(50);
    expect(result.largestPositionPct).toBe(70);
    // BND is a bond fund, so the largest single stock is AAPL
    expect(result.largestStock).toEqual({ ticker: 'AAPL', weightPct: 30 });
  });

  it('handles an empty portfolio without dividing by zero', () => {
    const result = calculatePortfolio([]);
    expect(result.totalMarketValue).toBe(0);
    expect(result.unrealizedGainPct).toBe(0);
    expect(result.largestPositionPct).toBe(0);
    expect(result.largestStock).toBeNull();
  });
});
