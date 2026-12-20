import type { INestApplication } from '@nestjs/common';
import { createTestApp, resetDatabase, type Gql, type GqlResult } from './setup';

const PASSWORD = 'correct horse battery staple';
const code = (r: GqlResult): string | undefined => r.errors?.[0]?.extensions?.code;

const SIGN_UP = `mutation($input: SignUpInput!) { signUp(input: $input) { token } }`;
const CREATE_CLIENT = `mutation($input: CreateClientInput!) { createClient(input: $input) { id email } }`;
const ADD_HOLDING = `mutation($input: AddHoldingInput!) { addHolding(input: $input) { id ticker shares costBasisPerShare } }`;
const REMOVE_HOLDING = `mutation($id: ID!) { removeHolding(id: $id) }`;
const UPSERT_FOUNDER = `mutation($input: UpsertFounderProfileInput!) { upsertFounderProfile(input: $input) { id companyName } }`;
const CLIENTS = `{ clients { id } }`;
const CLIENT_FULL = `query($id: ID!) { client(id: $id) { id type holdings { id ticker shares } founderProfile { companyName } } }`;

const founderInput = (clientId: string, companyName = 'Acme') => ({
  clientId,
  companyName,
  totalShares: 1000,
  fairValuePerShare: 2,
  vestingStartDate: '2024-01-01',
  companyCash: 1000,
  monthlyBurn: 100,
});

describe('per-advisor scoping (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  let ipSeq = 0;
  let tokenA: string;
  let tokenB: string;
  let clientB: string;
  let holdingB: string;

  const signUp = async (email: string): Promise<string> => {
    ipSeq += 1;
    const r = await gql(SIGN_UP, { input: { email, name: 'Test Advisor', password: PASSWORD } }, undefined, {
      'X-Forwarded-For': `10.1.0.${ipSeq}`,
    });
    return r.data.signUp.token;
  };

  beforeAll(async () => {
    ({ app, gql } = await createTestApp({ TRUST_PROXY: 'true', DEMO_MODE: 'false' }));
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDatabase();
    tokenA = await signUp('a@example.com');
    tokenB = await signUp('b@example.com');
    clientB = (await gql(CREATE_CLIENT, { input: { name: 'Bee Client', email: 'bee@example.com' } }, tokenB)).data
      .createClient.id;
    holdingB = (
      await gql(
        ADD_HOLDING,
        { input: { clientId: clientB, ticker: 'AAPL', shares: 10, costBasisPerShare: 100 } },
        tokenB,
      )
    ).data.addHolding.id;
    const f = await gql(UPSERT_FOUNDER, { input: founderInput(clientB) }, tokenB);
    expect(f.errors).toBeUndefined();
  });

  const expectBUnchanged = async () => {
    const r = await gql(CLIENT_FULL, { id: clientB }, tokenB);
    expect(r.errors).toBeUndefined();
    expect(r.data.client.type).toBe('FOUNDER');
    expect(r.data.client.holdings).toEqual([{ id: holdingB, ticker: 'AAPL', shares: 10 }]);
    expect(r.data.client.founderProfile).toEqual({ companyName: 'Acme' });
  };

  it("A's clients list does not include B's client; B still sees it", async () => {
    expect((await gql(CLIENTS, undefined, tokenA)).data.clients).toEqual([]);
    expect((await gql(CLIENTS, undefined, tokenB)).data.clients).toEqual([{ id: clientB }]);
  });

  it("A reading B's client by id → NOT_FOUND", async () => {
    const r = await gql(CLIENT_FULL, { id: clientB }, tokenA);
    expect(code(r)).toBe('NOT_FOUND');
    expect(r.data).toBeNull();
  });

  it("A adding a holding to B's client → NOT_FOUND, B unchanged", async () => {
    const r = await gql(
      ADD_HOLDING,
      { input: { clientId: clientB, ticker: 'AAPL', shares: 5, costBasisPerShare: 50 } },
      tokenA,
    );
    expect(code(r)).toBe('NOT_FOUND');
    const r2 = await gql(
      ADD_HOLDING,
      { input: { clientId: clientB, ticker: 'MSFT', shares: 5, costBasisPerShare: 50 } },
      tokenA,
    );
    expect(code(r2)).toBe('NOT_FOUND');
    await expectBUnchanged();
  });

  it("A removing B's holding → NOT_FOUND, B unchanged", async () => {
    const r = await gql(REMOVE_HOLDING, { id: holdingB }, tokenA);
    expect(code(r)).toBe('NOT_FOUND');
    await expectBUnchanged();
  });

  it("A upserting a founder profile on B's client → NOT_FOUND, B unchanged", async () => {
    const r = await gql(UPSERT_FOUNDER, { input: founderInput(clientB, 'Hijacked') }, tokenA);
    expect(code(r)).toBe('NOT_FOUND');
    await expectBUnchanged();
  });

  it("A upserting a founder profile on B's client never flips its type", async () => {
    const other = (await gql(CREATE_CLIENT, { input: { name: 'Plain One', email: 'plain@example.com' } }, tokenB)).data
      .createClient.id;
    const r = await gql(UPSERT_FOUNDER, { input: founderInput(other) }, tokenA);
    expect(code(r)).toBe('NOT_FOUND');
    const check = await gql(CLIENT_FULL, { id: other }, tokenB);
    expect(check.data.client.type).toBe('INDIVIDUAL');
    expect(check.data.client.founderProfile).toBeNull();
  });

  it('owner can still add (merging), remove and upsert on their own data', async () => {
    const add = await gql(
      ADD_HOLDING,
      { input: { clientId: clientB, ticker: 'aapl', shares: 10, costBasisPerShare: 200 } },
      tokenB,
    );
    expect(add.data.addHolding).toMatchObject({ id: holdingB, shares: 20, costBasisPerShare: 150 });
    const up = await gql(UPSERT_FOUNDER, { input: founderInput(clientB, 'Acme 2') }, tokenB);
    expect(up.data.upsertFounderProfile.companyName).toBe('Acme 2');
    expect((await gql(REMOVE_HOLDING, { id: holdingB }, tokenB)).data.removeHolding).toBe(true);
    expect(code(await gql(REMOVE_HOLDING, { id: holdingB }, tokenB))).toBe('NOT_FOUND');
  });

  it('two advisors may each create a client with the same email; the same advisor twice → CONFLICT', async () => {
    const input = { name: 'Same Person', email: 'same@example.com' };
    expect((await gql(CREATE_CLIENT, { input }, tokenA)).errors).toBeUndefined();
    expect((await gql(CREATE_CLIENT, { input }, tokenB)).errors).toBeUndefined();
    const dup = await gql(CREATE_CLIENT, { input }, tokenA);
    expect(code(dup)).toBe('CONFLICT');
    expect(dup.errors?.[0].message).toBe('A client with email same@example.com already exists');
  });
});

describe('write rate limit per advisor, not per shared IP (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;

  // TRUST_PROXY=false: every request has the same client IP, like advisors behind one office NAT.
  beforeAll(async () => ({ app, gql } = await createTestApp({ TRUST_PROXY: 'false', DEMO_MODE: 'false' })));
  afterAll(async () => app?.close());
  beforeEach(() => resetDatabase());

  it("advisor A using up the write limit does not block advisor B on the same IP", async () => {
    const signUp = async (email: string): Promise<string> =>
      (await gql(SIGN_UP, { input: { email, name: 'Test Advisor', password: PASSWORD } })).data.signUp.token;
    const tokenA = await signUp('a@example.com');
    const tokenB = await signUp('b@example.com');
    const create = (token: string, i: number) =>
      gql(CREATE_CLIENT, { input: { name: `Client ${i}`, email: `c${i}@example.com` } }, token);

    for (let i = 0; i < 60; i++) expect((await create(tokenA, i)).errors).toBeUndefined();
    expect(code(await create(tokenA, 60))).toBe('TOO_MANY_REQUESTS');
    const b = await create(tokenB, 0);
    expect(b.errors).toBeUndefined();
    expect(b.data.createClient.email).toBe('c0@example.com');
  });
});
