import type { INestApplication } from '@nestjs/common';
import { createTestApp, resetDatabase, type Gql, type GqlResult } from './setup';

const PASSWORD = 'correct horse battery staple';
const code = (r: GqlResult): string | undefined => r.errors?.[0]?.extensions?.code;
const message = (r: GqlResult): string => JSON.stringify(r.errors?.[0]?.extensions ?? r.errors?.[0]?.message ?? '');

const SIGN_UP = `mutation($input: SignUpInput!) { signUp(input: $input) { token } }`;
const CREATE_CLIENT = `mutation($input: CreateClientInput!) { createClient(input: $input) { id } }`;
const ADD_HOLDING = `mutation($input: AddHoldingInput!) { addHolding(input: $input) { id } }`;
const SET = `mutation($input: SetTargetAllocationInput!) { setTargetAllocation(input: $input) { ticker targetPct } }`;
const READ = `query($id: ID!) { client(id: $id) { targetAllocation { ticker targetPct }
  rebalance { totalValue maxDriftPct hasUnreliablePrices rows { ticker currentPct targetPct driftPct tradeValue tradeShares action } } } }`;

describe('target allocation (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  let ipSeq = 0;
  let tokenA: string;
  let tokenB: string;
  let clientA: string;

  const signUp = async (email: string): Promise<string> => {
    ipSeq += 1;
    const r = await gql(SIGN_UP, { input: { email, name: 'Test Advisor', password: PASSWORD } }, undefined, {
      'X-Forwarded-For': `10.8.0.${ipSeq}`,
    });
    return r.data.signUp.token;
  };
  const set = (targets: { ticker: string; targetPct: number }[], token = tokenA, clientId = clientA) =>
    gql(SET, { input: { clientId, targets } }, token);

  beforeAll(async () => {
    ({ app, gql } = await createTestApp({ TRUST_PROXY: 'true', DEMO_MODE: 'false', FMP_API_KEY: '' }));
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDatabase();
    tokenA = await signUp('a@example.com');
    tokenB = await signUp('b@example.com');
    clientA = (await gql(CREATE_CLIENT, { input: { name: 'Ay Client', email: 'ay@example.com' } }, tokenA)).data
      .createClient.id;
    await gql(ADD_HOLDING, { input: { clientId: clientA, ticker: 'AAPL', shares: 10, costBasisPerShare: 100 } }, tokenA);
  });

  it('sets, reads, replaces and clears a target; tickers are stored upper-case', async () => {
    const first = await set([
      { ticker: 'aapl', targetPct: 60 },
      { ticker: 'VTI', targetPct: 40 },
    ]);
    expect(first.errors).toBeUndefined();
    expect(first.data.setTargetAllocation).toEqual([
      { ticker: 'AAPL', targetPct: 60 },
      { ticker: 'VTI', targetPct: 40 },
    ]);

    const read = await gql(READ, { id: clientA }, tokenA);
    expect(read.data.client.targetAllocation).toHaveLength(2);
    const plan = read.data.client.rebalance;
    expect(plan.rows.map((r: { ticker: string }) => r.ticker).sort()).toEqual(['AAPL', 'VTI']);
    expect(plan.rows.find((r: { ticker: string }) => r.ticker === 'VTI').action).toBe('BUY'); // not held
    expect(plan.maxDriftPct).toBeGreaterThan(0);
    expect(plan.hasUnreliablePrices).toBe(true); // no FMP key in e2e: demo prices

    await set([{ ticker: 'MSFT', targetPct: 100 }]);
    const replaced = await gql(READ, { id: clientA }, tokenA);
    expect(replaced.data.client.targetAllocation).toEqual([{ ticker: 'MSFT', targetPct: 100 }]);
    const aapl = replaced.data.client.rebalance.rows.find((r: { ticker: string }) => r.ticker === 'AAPL');
    expect(aapl).toMatchObject({ action: 'SELL', targetPct: 0, tradeShares: 10 }); // held, not in target

    const cleared = await set([]);
    expect(cleared.data.setTargetAllocation).toEqual([]);
    const after = await gql(READ, { id: clientA }, tokenA);
    expect(after.data.client.targetAllocation).toEqual([]);
    expect(after.data.client.rebalance).toBeNull();
  });

  it('rejects targets that add up to 99.98', async () => {
    const r = await set([
      { ticker: 'AAPL', targetPct: 50 },
      { ticker: 'VTI', targetPct: 49.98 },
    ]);
    expect(code(r)).toBe('BAD_USER_INPUT');
    expect(message(r)).toContain('Targets add up to 99.98%; they must add up to 100%.');
  });

  it('accepts a sum within 0.01 of 100', async () => {
    const r = await set([
      { ticker: 'AAPL', targetPct: 33.33 },
      { ticker: 'VTI', targetPct: 33.33 },
      { ticker: 'BND', targetPct: 33.33 },
    ]);
    expect(r.errors).toBeUndefined();
  });

  it('rejects AAPL and aapl as duplicates', async () => {
    const r = await set([
      { ticker: 'AAPL', targetPct: 50 },
      { ticker: 'aapl', targetPct: 50 },
    ]);
    expect(code(r)).toBe('BAD_USER_INPUT');
    expect(message(r)).toContain('AAPL appears twice.');
  });

  it('rejects 51 rows', async () => {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const rows = Array.from({ length: 51 }, (_, i) => ({
      ticker: `${letters[Math.floor(i / 26)]}${letters[i % 26]}`,
      targetPct: i === 0 ? 51 : 1,
    }));
    const r = await set(rows);
    expect(code(r)).toBe('BAD_USER_INPUT');
    expect(message(r)).toContain('at most 50 rows');
  });

  it('rejects a bad ticker, zero, over 100, three decimals and 1e-7', async () => {
    expect(code(await set([{ ticker: 'AA1', targetPct: 100 }]))).toBe('BAD_USER_INPUT');
    expect(code(await set([{ ticker: 'AAPL', targetPct: 0 }]))).toBe('BAD_USER_INPUT');
    expect(code(await set([{ ticker: 'AAPL', targetPct: 100.5 }]))).toBe('BAD_USER_INPUT');
    expect(code(await set([{ ticker: 'AAPL', targetPct: 99.999 }]))).toBe('BAD_USER_INPUT');
    expect(code(await set([{ ticker: 'AAPL', targetPct: 1e-7 }]))).toBe('BAD_USER_INPUT');
    expect(
      code(await set([{ ticker: 'AAPL', targetPct: 99.99 }, { ticker: 'VTI', targetPct: 0.01 }, { ticker: 'BND', targetPct: 1e-12 }])),
    ).toBe('BAD_USER_INPUT');
  });

  it("another advisor's client is NOT_FOUND for set and for the fields", async () => {
    const r = await set([{ ticker: 'AAPL', targetPct: 100 }], tokenB);
    expect(code(r)).toBe('NOT_FOUND');
    await set([{ ticker: 'AAPL', targetPct: 100 }]);
    const read = await gql(READ, { id: clientA }, tokenB);
    expect(code(read)).toBe('NOT_FOUND');
    // and nothing was written by the failed attempt
    const own = await gql(READ, { id: clientA }, tokenA);
    expect(own.data.client.targetAllocation).toEqual([{ ticker: 'AAPL', targetPct: 100 }]);
  });
});
