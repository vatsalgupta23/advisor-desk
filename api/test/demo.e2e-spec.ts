import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DEMO_ADVISOR_EMAIL } from '../src/auth/auth.service';
import { seedDemoData } from '../src/demo/demo-data';
import { createTestApp, resetDatabase, type Gql, type GqlResult } from './setup';

const code = (r: GqlResult): string | undefined => r.errors?.[0]?.extensions?.code;
const DEMO_SIGN_IN = `mutation { demoSignIn { token advisor { email name } } }`;
const SIGN_IN = `mutation($input: SignInInput!) { signIn(input: $input) { token } }`;
const SIGN_UP = `mutation($input: SignUpInput!) { signUp(input: $input) { token } }`;
const CREATE_CLIENT = `mutation($input: CreateClientInput!) { createClient(input: $input) { id } }`;
const CLIENTS = `{ clients { id name email } }`;

describe('demo account (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  let ds: DataSource;
  let ipSeq = 0;
  const ip = () => ({ 'X-Forwarded-For': `10.4.0.${++ipSeq}` });
  const seed = () => ds.transaction((m) => seedDemoData(m));

  beforeAll(async () => {
    ({ app, gql } = await createTestApp({ TRUST_PROXY: 'true', DEMO_MODE: 'true' }));
    ds = app.get(DataSource);
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDatabase();
  });

  it('demoSignIn returns a session whose clients are the four demo clients', async () => {
    await seed();
    const r = await gql(DEMO_SIGN_IN, undefined, undefined, ip());
    expect(r.errors).toBeUndefined();
    expect(r.data.demoSignIn.advisor).toEqual({ email: DEMO_ADVISOR_EMAIL, name: 'Demo Advisor' });
    const list = await gql(CLIENTS, undefined, r.data.demoSignIn.token);
    expect(list.data.clients.map((c: { name: string }) => c.name).sort()).toEqual(
      ['David Okafor', 'Margaret Chen', 'Marcus Bell', 'Priya Raman'].sort(),
    );
  });

  it("another advisor's clients survive seedDemoData", async () => {
    const t = (
      await gql(SIGN_UP, { input: { email: 'other@example.com', name: 'Other', password: 'correct horse battery' } }, undefined, ip())
    ).data.signUp.token;
    await gql(CREATE_CLIENT, { input: { name: 'Mine', email: 'mine@example.com' } }, t);
    await seed();
    await seed();
    const list = await gql(CLIENTS, undefined, t);
    expect(list.data.clients.map((c: { name: string }) => c.name)).toEqual(['Mine']);
  });

  it('gives every demo client 365 days of history, and re-seeding does not pile up rows', async () => {
    await seed();
    await seed();
    const rows: { n: number; clients: number }[] = await ds.query(
      `SELECT count(*)::int AS n, count(DISTINCT "clientId")::int AS clients FROM "portfolio_snapshot"`,
    );
    expect(rows[0]).toEqual({ n: 4 * 365, clients: 4 });
  });

  it('running it twice leaves exactly four demo clients and signs demo visitors out', async () => {
    await seed();
    const first = (await gql(DEMO_SIGN_IN, undefined, undefined, ip())).data.demoSignIn.token;
    await seed();
    const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM "client"`);
    expect(n).toBe(4);
    const [{ a }] = await ds.query(`SELECT count(*)::int AS a FROM "advisor"`);
    expect(a).toBe(1);
    expect(code(await gql(CLIENTS, undefined, first))).toBe('UNAUTHENTICATED');
  });

  it('keeps the four clients complete (holdings and founder profiles)', async () => {
    await seed();
    const [{ h }] = await ds.query(`SELECT count(*)::int AS h FROM "holding"`);
    const [{ f }] = await ds.query(`SELECT count(*)::int AS f FROM "founder_profile"`);
    expect(h).toBe(10);
    expect(f).toBe(2);
  });

  it('signIn as the demo advisor with any password is UNAUTHENTICATED', async () => {
    await seed();
    const r = await gql(SIGN_IN, { input: { email: DEMO_ADVISOR_EMAIL, password: 'anything at all 123' } }, undefined, ip());
    expect(code(r)).toBe('UNAUTHENTICATED');
  });

  it('signUp with the demo email is CONFLICT after seeding', async () => {
    await seed();
    const r = await gql(SIGN_UP, { input: { email: DEMO_ADVISOR_EMAIL, name: 'Xy', password: 'correct horse battery' } }, undefined, ip());
    expect(code(r)).toBe('CONFLICT');
  });

  it('signUp with the demo or legacy email is CONFLICT even before either account exists', async () => {
    for (const email of [DEMO_ADVISOR_EMAIL, 'legacy@advisor-desk.local', ' Demo@Advisor-Desk.app ']) {
      const r = await gql(SIGN_UP, { input: { email, name: 'Xy', password: 'correct horse battery' } }, undefined, ip());
      expect(code(r)).toBe('CONFLICT');
      expect(r.errors?.[0].message).toBe('An account with this email already exists.');
    }
    const [{ a }] = await ds.query(`SELECT count(*)::int AS a FROM "advisor"`);
    expect(a).toBe(0);
  });

  it('demoSignIn is NOT_FOUND if the demo advisor has a password', async () => {
    await seed();
    await ds.query(`UPDATE "advisor" SET "passwordHash" = 'x' WHERE email = $1`, [DEMO_ADVISOR_EMAIL]);
    expect(code(await gql(DEMO_SIGN_IN, undefined, undefined, ip()))).toBe('NOT_FOUND');
  });

  it('seedDemoData opens its own transaction when given a plain manager, and stays idempotent', async () => {
    await seedDemoData(ds.manager);
    const advisor = await seedDemoData(ds.manager);
    const [{ c }] = await ds.query(`SELECT count(*)::int AS c FROM "client" WHERE "advisorId" = $1`, [advisor.id]);
    const [{ h }] = await ds.query(
      `SELECT count(*)::int AS h FROM "holding" h JOIN "client" c ON c.id = h."clientId" WHERE c."advisorId" = $1`,
      [advisor.id],
    );
    const [{ f }] = await ds.query(
      `SELECT count(*)::int AS f FROM "founder_profile" f JOIN "client" c ON c.id = f."clientId" WHERE c."advisorId" = $1`,
      [advisor.id],
    );
    expect({ c, h, f }).toEqual({ c: 4, h: 10, f: 2 });
  });

  it('seedDemoData resets a password hash that landed on the demo advisor', async () => {
    await seed();
    await ds.query(`UPDATE "advisor" SET "passwordHash" = 'x' WHERE email = $1`, [DEMO_ADVISOR_EMAIL]);
    await seed();
    const [row] = await ds.query(`SELECT "passwordHash" FROM "advisor" WHERE email = $1`, [DEMO_ADVISOR_EMAIL]);
    expect(row.passwordHash).toBeNull();
  });

  it('demoSignIn is NOT_FOUND when the demo advisor does not exist', async () => {
    expect(code(await gql(DEMO_SIGN_IN, undefined, undefined, ip()))).toBe('NOT_FOUND');
  });

  it('demoSignIn is NOT_FOUND when DEMO_MODE is off', async () => {
    const off = await createTestApp({ TRUST_PROXY: 'true', DEMO_MODE: 'false' });
    try {
      await seed();
      expect(code(await off.gql(DEMO_SIGN_IN, undefined, undefined, ip()))).toBe('NOT_FOUND');
    } finally {
      await off.app.close();
    }
  });
});
