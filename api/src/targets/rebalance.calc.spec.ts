import { rebalance, type RebalancePosition } from './rebalance.calc';

const pos = (ticker: string, shares: number, price: number): RebalancePosition => ({
  ticker,
  shares,
  price,
  marketValue: shares * price,
});

describe('rebalance', () => {
  it('a portfolio already at target holds everything', () => {
    const plan = rebalance(
      [pos('AAPL', 50, 100), pos('VTI', 50, 100)],
      [
        { ticker: 'AAPL', targetPct: 50 },
        { ticker: 'VTI', targetPct: 50 },
      ],
      new Map(),
    );
    expect(plan.totalValue).toBe(10000);
    expect(plan.maxDriftPct).toBe(0);
    expect(plan.rows.every((r) => r.action === 'HOLD' && r.tradeShares === 0)).toBe(true);
  });

  it('a target ticker the client does not hold is a buy, priced from the price map', () => {
    const plan = rebalance([pos('AAPL', 100, 100)], [
      { ticker: 'AAPL', targetPct: 80 },
      { ticker: 'MSFT', targetPct: 20 },
    ], new Map([['MSFT', 400]]));
    const msft = plan.rows.find((r) => r.ticker === 'MSFT')!;
    expect(msft).toMatchObject({ currentPct: 0, targetPct: 20, driftPct: -20, tradeValue: 2000, tradeShares: 5, action: 'BUY' });
    const aapl = plan.rows.find((r) => r.ticker === 'AAPL')!;
    expect(aapl).toMatchObject({ driftPct: 20, tradeValue: -2000, tradeShares: 20, action: 'SELL' });
    expect(plan.maxDriftPct).toBe(20);
  });

  it('a holding missing from the target is sold in full, fractional shares included', () => {
    const plan = rebalance([pos('AAPL', 10, 100), pos('TSLA', 2.5, 200)], [{ ticker: 'AAPL', targetPct: 100 }], new Map());
    const tsla = plan.rows.find((r) => r.ticker === 'TSLA')!;
    expect(tsla).toMatchObject({ targetPct: 0, action: 'SELL', tradeShares: 2.5, tradeValue: -500 });
    expect(plan.rows[0].ticker).toBe('AAPL'); // |+500| ties |-500|; stable order keeps AAPL first
  });

  it('rounds trade shares down to whole shares', () => {
    const plan = rebalance([pos('AAPL', 100, 100)], [
      { ticker: 'AAPL', targetPct: 70 },
      { ticker: 'VTI', targetPct: 30 },
    ], new Map([['VTI', 70]]));
    // buy 3000 of VTI at 70 = 42.857 shares -> 42
    expect(plan.rows.find((r) => r.ticker === 'VTI')).toMatchObject({ tradeShares: 42, action: 'BUY' });
  });

  it('holds when drift is under half a point or the trade is under one share', () => {
    const small = rebalance([pos('AAPL', 100.4, 100), pos('VTI', 99.6, 100)], [
      { ticker: 'AAPL', targetPct: 50 },
      { ticker: 'VTI', targetPct: 50 },
    ], new Map());
    expect(small.rows.every((r) => r.action === 'HOLD')).toBe(true);
    const oneShare = rebalance([pos('BRK', 1, 100000), pos('VTI', 1, 100)], [
      { ticker: 'BRK', targetPct: 99.8 },
      { ticker: 'VTI', targetPct: 0.2 },
    ], new Map());
    expect(oneShare.rows.every((r) => r.action === 'HOLD')).toBe(true);
  });

  it('sorts rows by absolute trade value, largest first', () => {
    const plan = rebalance([pos('A', 10, 100), pos('B', 10, 100), pos('C', 10, 100)], [
      { ticker: 'A', targetPct: 20 },
      { ticker: 'B', targetPct: 30 },
      { ticker: 'C', targetPct: 50 },
    ], new Map());
    const vals = plan.rows.map((r) => Math.abs(r.tradeValue));
    expect(vals).toEqual([...vals].sort((x, y) => y - x));
  });

  it('an empty portfolio has a total of 0 and holds every target', () => {
    const plan = rebalance([], [{ ticker: 'AAPL', targetPct: 100 }], new Map([['AAPL', 100]]));
    expect(plan.totalValue).toBe(0);
    expect(plan.maxDriftPct).toBe(0);
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0]).toMatchObject({ action: 'HOLD', tradeShares: 0, tradeValue: 0 });
  });
});
