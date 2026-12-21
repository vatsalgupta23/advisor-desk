import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PriceService, PriceSource, type Quote } from '../src/pricing/price.service';
import { SnapshotsService, todayUtc } from '../src/snapshots/snapshots.service';
import { createTestApp, resetDatabase, type Gql, type GqlResult } from './setup';

const PASSWORD = 'correct horse battery staple';
const code = (r: GqlResult): string | undefined => r.errors?.[0]?.extensions?.code;

const SIGN_UP = `mutation($input: SignUpInput!) { signUp(input: $input) { token } }`;
const CREATE_CLIENT = `mutation($input: CreateClientInput!) { createClient(input: $input) { id } }`;
const ADD_HOLDING = `mutation($input: AddHoldingInput!) { addHolding(input: $input) { id } }`;
const UPDATE_HOLDING = `mutation($input: UpdateHoldingInput!) { updateHolding(input: $input) { id } }`;
const HISTORY = `query($id: ID!, $days: Int) { client(id: $id) { valueHistory(days: $days) { date marketValue costBasis } } }`;
const HISTORY_DEFAULT = `query($id: ID!) { client(id: $id) { valueHistory { date } } }`;

const daysAgo = (n: number): string => {
  const d = new Date(`${todayUtc()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

describe('portfolio snapshots (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  let ds: DataSource;
  let snapshots: SnapshotsService;
  let ipSeq = 0;
  let tokenA: string;
  let tokenB: string;
  let clientA: string;
  let holdingA: string;

  const signUp = async (email: string): Promise<string> => {
    ipSeq += 1;
    const r = await gql(SIGN_UP, { input: { email, name: 'Test Advisor', password: PASSWORD } }, undefined, {
      'X-Forwarded-For': `10.7.0.${ipSeq}`,
    });
    return r.data.signUp.token;
  };
  const rows = (): Promise<{ date: string; marketValue: string }[]> =>
    ds.query(`SELECT to_char("date", 'YYYY-MM-DD') AS date, "marketValue" FROM "portfolio_snapshot" ORDER BY "date"`);

  beforeAll(async () => {
    ({ app, gql } = await createTestApp({ TRUST_PROXY: 'true', DEMO_MODE: 'false' }));
    ds = app.get(DataSource);
    snapshots = app.get(SnapshotsService);
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDatabase();
    tokenA = await signUp('a@example.com');
    tokenB = await signUp('b@example.com');
    clientA = (await gql(CREATE_CLIENT, { input: { name: 'Ay Client', email: 'ay@example.com' } }, tokenA)).data
      .createClient.id;
    holdingA = (
      await gql(ADD_HOLDING, { input: { clientId: clientA, ticker: 'AAPL', shares: 10, costBasisPerShare: 100 } }, tokenA)
    ).data.addHolding.id;
  });

  it('snapshotAll twice on the same date leaves one row and the second value wins', async () => {
    const date = todayUtc();
    expect(await snapshots.snapshotAll(date)).toBe(1);
    expect(Number((await rows())[0].marketValue)).toBeGreaterThan(0);
    const first = Number((await rows())[0].marketValue);

    await gql(UPDATE_HOLDING, { input: { id: holdingA, shares: 20, costBasisPerShare: 100 } }, tokenA);
    expect(await snapshots.snapshotAll(date)).toBe(1);
    const after = await rows();
    expect(after).toHaveLength(1);
    expect(Number(after[0].marketValue)).toBeCloseTo(first * 2, 2);
  });

  it('two runs at once still leave one row per client for the day', async () => {
    const date = todayUtc();
    await Promise.all([snapshots.snapshotAll(date), snapshots.snapshotAll(date)]);
    expect(await rows()).toHaveLength(1);
  });

  it('covers every advisor\'s clients', async () => {
    await gql(CREATE_CLIENT, { input: { name: 'Bee Client', email: 'bee@example.com' } }, tokenB);
    expect(await snapshots.snapshotAll(todayUtc())).toBe(2);
  });

  it('valueHistory returns the owner\'s points oldest first, limited to the window', async () => {
    await snapshots.snapshotAll(daysAgo(40));
    await snapshots.snapshotAll(daysAgo(5));
    await snapshots.snapshotAll(daysAgo(10));
    await snapshots.snapshotAll(todayUtc());
    const r = await gql(HISTORY, { id: clientA, days: 30 }, tokenA);
    expect(r.errors).toBeUndefined();
    const points = r.data.client.valueHistory as { date: string; marketValue: number; costBasis: number }[];
    expect(points.map((p) => p.date)).toEqual([daysAgo(10), daysAgo(5), todayUtc()]);
    expect(points[0].marketValue).toBeGreaterThan(0);
    expect(points[0].costBasis).toBe(1000);
  });

  it('defaults to 180 days', async () => {
    await snapshots.snapshotAll(daysAgo(200));
    await snapshots.snapshotAll(daysAgo(100));
    const r = await gql(HISTORY_DEFAULT, { id: clientA }, tokenA);
    expect(r.data.client.valueHistory.map((p: { date: string }) => p.date)).toEqual([daysAgo(100)]);
  });

  it("another advisor can't read the client's history", async () => {
    await snapshots.snapshotAll(todayUtc());
    const r = await gql(HISTORY, { id: clientA, days: 30 }, tokenB);
    expect(code(r)).toBe('NOT_FOUND');
  });

  it.each([0, 731, -1])('days: %s is BAD_USER_INPUT', async (days) => {
    const r = await gql(HISTORY, { id: clientA, days }, tokenA);
    expect(code(r)).toBe('BAD_USER_INPUT');
  });

  it('accepts the limits 1 and 730', async () => {
    expect((await gql(HISTORY, { id: clientA, days: 1 }, tokenA)).errors).toBeUndefined();
    expect((await gql(HISTORY, { id: clientA, days: 730 }, tokenA)).errors).toBeUndefined();
  });

  it('deleting the client deletes its snapshots', async () => {
    await snapshots.snapshotAll(todayUtc());
    expect(await rows()).toHaveLength(1);
    await ds.query(`DELETE FROM "client" WHERE id = $1`, [clientA]);
    expect(await rows()).toHaveLength(0);
  });
});

describe('portfolio snapshots, live price key and mid-run deletes (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  let ds: DataSource;
  let snapshots: SnapshotsService;
  let prices: PriceService;
  let token: string;
  const clients: string[] = [];

  const quote = (ticker: string, source: PriceSource): Quote => ({ ticker, price: 100, source, fetchedAt: new Date() });
  const sourceFor = (map: Record<string, PriceSource>) =>
    jest.spyOn(prices, 'getQuotes').mockImplementation(async (tickers: string[]) =>
      new Map(tickers.map((t) => [t.toUpperCase(), quote(t.toUpperCase(), map[t.toUpperCase()] ?? PriceSource.LIVE)])),
    );
  const count = async (): Promise<number> => (await ds.query(`SELECT 1 FROM "portfolio_snapshot"`)).length;

  beforeAll(async () => {
    ({ app, gql } = await createTestApp({ TRUST_PROXY: 'true', DEMO_MODE: 'false', FMP_API_KEY: 'test-key' }));
    ds = app.get(DataSource);
    snapshots = app.get(SnapshotsService);
    prices = app.get(PriceService, { strict: false });
  });
  afterAll(async () => app?.close());
  afterEach(() => jest.restoreAllMocks());
  beforeEach(async () => {
    await resetDatabase();
    clients.length = 0;
    token = (
      await gql(SIGN_UP, { input: { email: 'live@example.com', name: 'Live Advisor', password: PASSWORD } }, undefined, {
        'X-Forwarded-For': '10.7.1.1',
      })
    ).data.signUp.token;
    for (const [i, ticker] of ['AAPL', 'MSFT'].entries()) {
      const id = (await gql(CREATE_CLIENT, { input: { name: `Client ${i}`, email: `c${i}@example.com` } }, token)).data
        .createClient.id;
      await gql(ADD_HOLDING, { input: { clientId: id, ticker, shares: 10, costBasisPerShare: 100 } }, token);
      clients.push(id);
    }
  });

  it('with a live key, skips a client priced from the demo fallback and records live and stale ones', async () => {
    sourceFor({ AAPL: PriceSource.DEMO, MSFT: PriceSource.STALE });
    expect(await snapshots.snapshotAll(todayUtc())).toBe(1);
    const saved = await ds.query(`SELECT "clientId" FROM "portfolio_snapshot"`);
    expect(saved).toEqual([{ clientId: clients[1] }]);
  });

  it('with a live key and live prices, records every client', async () => {
    sourceFor({});
    expect(await snapshots.snapshotAll(todayUtc())).toBe(2);
  });

  it('a client deleted mid-run is skipped and the other clients are still recorded', async () => {
    const spy = sourceFor({});
    const priced = spy.getMockImplementation()!;
    spy.mockImplementation(async (tickers: string[]) => {
      await ds.query(`DELETE FROM "client" WHERE "id" = $1`, [clients[0]]);
      return priced(tickers);
    });
    expect(await snapshots.snapshotAll(todayUtc())).toBe(1);
    expect(await count()).toBe(1);
  });
});
