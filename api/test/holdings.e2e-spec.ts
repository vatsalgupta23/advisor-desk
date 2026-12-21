import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createTestApp, resetDatabase, type Gql, type GqlResult } from './setup';

const PASSWORD = 'correct horse battery staple';
const code = (r: GqlResult): string | undefined => r.errors?.[0]?.extensions?.code;

const SIGN_UP = `mutation($input: SignUpInput!) { signUp(input: $input) { token } }`;
const CREATE_CLIENT = `mutation($input: CreateClientInput!) { createClient(input: $input) { id } }`;
const ADD_HOLDING = `mutation($input: AddHoldingInput!) { addHolding(input: $input) { id } }`;
const UPDATE_HOLDING = `mutation($input: UpdateHoldingInput!) { updateHolding(input: $input) { id ticker shares costBasisPerShare } }`;
const CLIENT_HOLDINGS = `query($id: ID!) { client(id: $id) { holdings { id ticker shares costBasisPerShare } } }`;

describe('updateHolding (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  let ipSeq = 0;
  let tokenA: string;
  let tokenB: string;
  let clientA: string;
  let holdingA: string;

  const signUp = async (email: string): Promise<string> => {
    ipSeq += 1;
    const r = await gql(SIGN_UP, { input: { email, name: 'Test Advisor', password: PASSWORD } }, undefined, {
      'X-Forwarded-For': `10.2.0.${ipSeq}`,
    });
    return r.data.signUp.token;
  };
  const input = (over: Record<string, unknown> = {}) => ({
    id: holdingA,
    shares: 25,
    costBasisPerShare: 120,
    ...over,
  });
  const expectAUnchanged = async () => {
    const r = await gql(CLIENT_HOLDINGS, { id: clientA }, tokenA);
    expect(r.data.client.holdings).toEqual([{ id: holdingA, ticker: 'AAPL', shares: 10, costBasisPerShare: 100 }]);
  };

  beforeAll(async () => {
    ({ app, gql } = await createTestApp({ TRUST_PROXY: 'true', DEMO_MODE: 'false' }));
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDatabase();
    tokenA = await signUp('a@example.com');
    tokenB = await signUp('b@example.com');
    clientA = (await gql(CREATE_CLIENT, { input: { name: 'Ay Client', email: 'ay@example.com' } }, tokenA)).data
      .createClient.id;
    holdingA = (
      await gql(
        ADD_HOLDING,
        { input: { clientId: clientA, ticker: 'AAPL', shares: 10, costBasisPerShare: 100 } },
        tokenA,
      )
    ).data.addHolding.id;
  });

  it('owner updates shares and cost, and a re-read shows them', async () => {
    const r = await gql(UPDATE_HOLDING, { input: input() }, tokenA);
    expect(r.errors).toBeUndefined();
    expect(r.data.updateHolding).toEqual({ id: holdingA, ticker: 'AAPL', shares: 25, costBasisPerShare: 120 });
    const again = await gql(CLIENT_HOLDINGS, { id: clientA }, tokenA);
    expect(again.data.client.holdings).toEqual([{ id: holdingA, ticker: 'AAPL', shares: 25, costBasisPerShare: 120 }]);
  });

  it("another advisor updating A's holding → NOT_FOUND and nothing changes", async () => {
    const r = await gql(UPDATE_HOLDING, { input: input() }, tokenB);
    expect(code(r)).toBe('NOT_FOUND');
    await expectAUnchanged();
  });

  it.each([0, -1, 1e13])('shares %p → BAD_USER_INPUT', async (shares) => {
    const r = await gql(UPDATE_HOLDING, { input: input({ shares }) }, tokenA);
    expect(code(r)).toBe('BAD_USER_INPUT');
    await expectAUnchanged();
  });

  it.each([0, -1, 1e13])('cost %p → BAD_USER_INPUT', async (costBasisPerShare) => {
    const r = await gql(UPDATE_HOLDING, { input: input({ costBasisPerShare }) }, tokenA);
    expect(code(r)).toBe('BAD_USER_INPUT');
    await expectAUnchanged();
  });

  it('non-UUID id → BAD_USER_INPUT', async () => {
    const r = await gql(UPDATE_HOLDING, { input: input({ id: 'not-a-uuid' }) }, tokenA);
    expect(code(r)).toBe('BAD_USER_INPUT');
  });

  it('unknown UUID → NOT_FOUND', async () => {
    const r = await gql(
      UPDATE_HOLDING,
      { input: input({ id: '00000000-0000-4000-8000-000000000000' }) },
      tokenA,
    );
    expect(code(r)).toBe('NOT_FOUND');
  });

  it('unauthenticated → UNAUTHENTICATED', async () => {
    const r = await gql(UPDATE_HOLDING, { input: input() });
    expect(code(r)).toBe('UNAUTHENTICATED');
  });

  it('an add that waits on a holding row lock sees a concurrent delete and inserts fresh, not a lost add', async () => {
    const qr = app.get(DataSource).createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    await qr.query(`SELECT 1 FROM "holding" WHERE "id" = $1 FOR UPDATE`, [holdingA]);
    const pending = gql(
      ADD_HOLDING,
      { input: { clientId: clientA, ticker: 'AAPL', shares: 5, costBasisPerShare: 50 } },
      tokenA,
    );
    await new Promise((r) => setTimeout(r, 400));
    await qr.query(`DELETE FROM "holding" WHERE "id" = $1`, [holdingA]);
    await qr.commitTransaction();
    await qr.release();
    expect((await pending).errors).toBeUndefined();
    const read = await gql(CLIENT_HOLDINGS, { id: clientA }, tokenA);
    expect(read.data.client.holdings).toEqual([
      expect.objectContaining({ ticker: 'AAPL', shares: 5, costBasisPerShare: 50 }),
    ]);
  });
});
