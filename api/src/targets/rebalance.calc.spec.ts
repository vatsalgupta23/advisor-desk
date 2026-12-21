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
  });

  it('holds when drift is at least half a point but the trade is under one share', () => {
    // 1 BRK @ 100000 + 100 VTI @ 1: total 100100. Target BRK 99.4% -> the gap is about 0.5% (99.9% held), a trade of about 500.6, which is under one BRK share (100000).
    const plan = rebalance([pos('BRK', 1, 100000), pos('VTI', 100, 1)], [
      { ticker: 'BRK', targetPct: 99.4 },
      { ticker: 'VTI', targetPct: 0.6 },
    ], new Map());
    const brk = plan.rows.find((r) => r.ticker === 'BRK')!;
    expect(Math.abs(brk.driftPct)).toBeGreaterThanOrEqual(0.5);
    expect(brk).toMatchObject({ action: 'HOLD', tradeShares: 0, tradeValue: 0 });
  });

  it('always sells a held ticker that is not in the target, even under the hold band', () => {
    const plan = rebalance([pos('AAPL', 1000, 100), pos('TSLA', 2, 100)], [{ ticker: 'AAPL', targetPct: 100 }], new Map());
    expect(plan.rows.find((r) => r.ticker === 'TSLA')).toMatchObject({ action: 'SELL', tradeShares: 2, tradeValue: -200 });
  });

  it('lists HOLD rows after trades, with a zero trade, ordered by ticker', () => {
    const plan = rebalance([pos('ZZZ', 50, 100), pos('AAA', 50, 100), pos('MID', 0.0001, 100)], [
      { ticker: 'ZZZ', targetPct: 30 },
      { ticker: 'AAA', targetPct: 70 },
      { ticker: 'MID', targetPct: 0.0001 },
    ], new Map());
    expect(plan.rows.map((r) => r.action)).toEqual(['BUY', 'SELL', 'HOLD']);
    expect(plan.rows[2]).toMatchObject({ ticker: 'MID', tradeValue: 0, tradeShares: 0 });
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
