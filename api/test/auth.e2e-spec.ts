import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createSessionToken } from '../src/auth/session-token';
import { createTestApp, resetDatabase, type Gql, type GqlResult } from './setup';

const PASSWORD = 'correct horse battery staple';
const BAD_CREDENTIALS = 'Email or password is incorrect.';

const SIGN_UP = `mutation SignUp($input: SignUpInput!) {
  signUp(input: $input) { token expiresAt advisor { id email name } }
}`;
const SIGN_IN = `mutation SignIn($input: SignInInput!) {
  signIn(input: $input) { token expiresAt advisor { id email name } }
}`;
const ME = '{ me { id email name } }';
const CLIENTS = '{ clients { id } }';
const SIGN_OUT = 'mutation { signOut }';
const DEMO_SIGN_IN = 'mutation { demoSignIn { token advisor { email } } }';
const AUTH_CONFIG = '{ authConfig { demoEnabled } }';

const code = (r: GqlResult): string | undefined => r.errors?.[0]?.extensions?.code;

// signUp/signIn are rate limited per client IP, so with TRUST_PROXY=true each call in the main
// suite comes from its own X-Forwarded-For address and tests never trip each other's limits.
let ipSeq = 0;
const freshIp = (): Record<string, string> => {
  ipSeq += 1;
  return { 'X-Forwarded-For': `10.0.${Math.floor(ipSeq / 250)}.${(ipSeq % 250) + 1}` };
};

describe('auth (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  let db: DataSource;

  const signUp = (email: string, name = 'Ada Lovelace', password = PASSWORD) =>
    gql(SIGN_UP, { input: { email, name, password } }, undefined, freshIp());
  const signIn = (email: string, password = PASSWORD) =>
    gql(SIGN_IN, { input: { email, password } }, undefined, freshIp());

  beforeAll(async () => {
    ({ app, gql } = await createTestApp({ TRUST_PROXY: 'true' }));
    db = app.get(DataSource);
  });
  afterAll(async () => app?.close());
  beforeEach(() => resetDatabase());

  it('signUp returns a token, and me with that token returns the advisor', async () => {
    const before = Date.now();
    const r = await signUp('ada@example.com');
    expect(r.errors).toBeUndefined();
    const { token, advisor, expiresAt } = r.data.signUp;
    expect(typeof token).toBe('string');
    expect(advisor).toMatchObject({ email: 'ada@example.com', name: 'Ada Lovelace' });
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    expect(new Date(expiresAt).getTime()).toBeGreaterThanOrEqual(before + sevenDays - 1000);
    expect(new Date(expiresAt).getTime()).toBeLessThanOrEqual(Date.now() + sevenDays + 1000);

    const me = await gql(ME, undefined, token);
    expect(me.errors).toBeUndefined();
    expect(me.data.me).toEqual(advisor);
  });

  it('stores only the token hash, never the token', async () => {
    const { token } = (await signUp('ada@example.com')).data.signUp;
    const rows: { tokenHash: string }[] = await db.query('SELECT "tokenHash" FROM "session"');
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toContain(rows[0].tokenHash);
  });

  it('stores the email lower-cased and finds it regardless of case or spaces', async () => {
    const r = await signUp('Ada@Example.COM');
    expect(r.data.signUp.advisor.email).toBe('ada@example.com');
    const rows: { email: string }[] = await db.query('SELECT email FROM advisor');
    expect(rows).toEqual([{ email: 'ada@example.com' }]);

    const s = await signIn('  ADA@example.com ');
    expect(s.errors).toBeUndefined();
    expect(s.data.signIn.advisor.email).toBe('ada@example.com');
  });

  it('rejects a duplicate sign-up (any case) with CONFLICT', async () => {
    await signUp('ada@example.com');
    const r = await signUp('ADA@example.com', 'Someone Else');
    expect(code(r)).toBe('CONFLICT');
    expect(r.data).toBeNull();
  });

  it('rejects a too-short password with BAD_USER_INPUT', async () => {
    const r = await signUp('ada@example.com', 'Ada', 'short');
    expect(code(r)).toBe('BAD_USER_INPUT');
  });

  it('signIn with the right password returns a new working token', async () => {
    const first = (await signUp('ada@example.com')).data.signUp.token;
    const r = await signIn('ada@example.com');
    expect(r.errors).toBeUndefined();
    expect(r.data.signIn.token).not.toBe(first);
    const me = await gql(ME, undefined, r.data.signIn.token);
    expect(me.data.me.email).toBe('ada@example.com');
  });

  it('wrong password and unknown email both give UNAUTHENTICATED with the same message', async () => {
    await signUp('ada@example.com');
    for (const r of [await signIn('ada@example.com', 'wrong password 123'), await signIn('nobody@example.com')]) {
      expect(code(r)).toBe('UNAUTHENTICATED');
      expect(r.errors?.[0].message).toBe(BAD_CREDENTIALS);
      expect(r.data).toBeNull();
    }
  });

  it('protected operations without a token are UNAUTHENTICATED', async () => {
    expect(code(await gql(CLIENTS))).toBe('UNAUTHENTICATED');
    expect(code(await gql(ME))).toBe('UNAUTHENTICATED');
    expect(code(await gql(SIGN_OUT))).toBe('UNAUTHENTICATED');
  });

  it('a tampered or garbage token is UNAUTHENTICATED, never a server error', async () => {
    const { token } = (await signUp('ada@example.com')).data.signUp as { token: string };
    const flip = (s: string, i: number) => s.slice(0, i) + (s[i] === 'A' ? 'B' : 'A') + s.slice(i + 1);
    const dot = token.indexOf('.');
    for (const bad of [flip(token, 0), flip(token, dot + 1), 'abc', 'a.b', `${token}x`, 'x'.repeat(5000)]) {
      const r = await gql(ME, undefined, bad);
      expect(code(r)).toBe('UNAUTHENTICATED');
    }
  });

  it('a token signed with another secret is UNAUTHENTICATED even if its hash is in the database', async () => {
    const advisorId = (await signUp('ada@example.com')).data.signUp.advisor.id;
    const forged = createSessionToken('some-other-secret-that-is-long-enough-1');
    await db.query(`INSERT INTO "session" ("tokenHash", "advisorId", "expiresAt") VALUES ($1, $2, now() + interval '1 day')`, [
      forged.tokenHash,
      advisorId,
    ]);
    expect(code(await gql(ME, undefined, forged.cookieValue))).toBe('UNAUTHENTICATED');
  });

  it('an expired session is UNAUTHENTICATED and its row is deleted', async () => {
    const { token } = (await signUp('ada@example.com')).data.signUp;
    await db.query(`UPDATE "session" SET "expiresAt" = now() - interval '1 second'`);
    expect(code(await gql(ME, undefined, token))).toBe('UNAUTHENTICATED');
    const [{ count }] = await db.query('SELECT count(*)::int AS count FROM "session"');
    expect(count).toBe(0);
  });

  it('signOut ends only that session; the old token no longer works', async () => {
    const a = (await signUp('ada@example.com')).data.signUp.token;
    const b = (await signIn('ada@example.com')).data.signIn.token;
    const out = await gql(SIGN_OUT, undefined, a);
    expect(out.errors).toBeUndefined();
    expect(out.data.signOut).toBe(true);
    expect(code(await gql(ME, undefined, a))).toBe('UNAUTHENTICATED');
    expect((await gql(ME, undefined, b)).data.me.email).toBe('ada@example.com');
  });

  it('demoSignIn is NOT_FOUND when DEMO_MODE is unset, and authConfig says so without a token', async () => {
    expect(code(await gql(DEMO_SIGN_IN))).toBe('NOT_FOUND');
    const cfg = await gql(AUTH_CONFIG);
    expect(cfg.errors).toBeUndefined();
    expect(cfg.data.authConfig.demoEnabled).toBe(false);
  });

  it('never exposes passwordHash in the schema', async () => {
    const r = await gql('{ me { passwordHash } }');
    expect(r.errors?.[0].extensions.code).toBe('GRAPHQL_VALIDATION_FAILED');
  });
});

describe('auth rate limit behind a trusted proxy (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  beforeAll(async () => ({ app, gql } = await createTestApp({ TRUST_PROXY: 'true' })));
  afterAll(async () => app?.close());
  beforeEach(() => resetDatabase());

  it('the sixth signIn from one client IP is TOO_MANY_REQUESTS; another IP is unaffected', async () => {
    const attempt = (ip: string) =>
      gql(SIGN_IN, { input: { email: 'nobody@example.com', password: 'whatever' } }, undefined, { 'X-Forwarded-For': ip });
    for (let i = 0; i < 5; i++) expect(code(await attempt('203.0.113.7'))).toBe('UNAUTHENTICATED');
    expect(code(await attempt('203.0.113.7'))).toBe('TOO_MANY_REQUESTS');
    expect(code(await attempt('203.0.113.8'))).toBe('UNAUTHENTICATED');
  });

  it('aliasing signIn many times in one request gives no extra guesses', async () => {
    const ip = { 'X-Forwarded-For': '203.0.113.9' };
    const fields = Array.from(
      { length: 6 },
      (_, i) => `a${i}: signIn(input: { email: "nobody@example.com", password: "guess ${i}" }) { token }`,
    );
    // Mutation fields run serially and the first failure stops the rest: one guess per request.
    const r = await gql(`mutation { ${fields.join(' ')} }`, undefined, undefined, ip);
    expect(r.errors?.map((e) => e.extensions?.code)).toEqual(['UNAUTHENTICATED']);
    const attempt = () =>
      gql(SIGN_IN, { input: { email: 'nobody@example.com', password: 'whatever' } }, undefined, ip);
    for (let i = 0; i < 4; i++) expect(code(await attempt())).toBe('UNAUTHENTICATED');
    expect(code(await attempt())).toBe('TOO_MANY_REQUESTS');
  });
});

describe('auth rate limit without TRUST_PROXY (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  beforeAll(async () => ({ app, gql } = await createTestApp({ TRUST_PROXY: 'false' })));
  afterAll(async () => app?.close());
  beforeEach(() => resetDatabase());

  it('ignores a spoofed X-Forwarded-For, so rotating it does not bypass the limit', async () => {
    const attempt = (i: number) =>
      gql(SIGN_IN, { input: { email: 'nobody@example.com', password: 'whatever' } }, undefined, {
        'X-Forwarded-For': `203.0.113.${i}`,
      });
    for (let i = 0; i < 5; i++) expect(code(await attempt(i))).toBe('UNAUTHENTICATED');
    expect(code(await attempt(99))).toBe('TOO_MANY_REQUESTS');
  });
});

describe('auth with DEMO_MODE=true (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  beforeAll(async () => ({ app, gql } = await createTestApp({ DEMO_MODE: 'true' })));
  afterAll(async () => app?.close());
  beforeEach(() => resetDatabase());

  it('authConfig.demoEnabled is true', async () => {
    const cfg = await gql(AUTH_CONFIG);
    expect(cfg.data.authConfig.demoEnabled).toBe(true);
  });
});
