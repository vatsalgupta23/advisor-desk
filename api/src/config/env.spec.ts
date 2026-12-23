import { DEV_ONLY_SESSION_SECRET, validateEnv } from './env';

describe('validateEnv', () => {
  it('requires DATABASE_URL in production', () => {
    expect(() => validateEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
  });

  it('applies development defaults', () => {
    const env = validateEnv({ DATABASE_URL: 'postgres://x' });
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
      PRICE_CACHE_SECONDS: 60,
      DB_LOGGING: false,
      CORS_ORIGINS: ['http://localhost:3000'],
    });
  });

  it('runs the snapshot scheduler by default and lets SNAPSHOT_SCHEDULER=false turn it off', () => {
    expect(validateEnv({ DATABASE_URL: 'x' }).SNAPSHOT_SCHEDULER).toBe(true);
    expect(validateEnv({ DATABASE_URL: 'x', SNAPSHOT_SCHEDULER: 'false' }).SNAPSHOT_SCHEDULER).toBe(false);
    expect(() => validateEnv({ DATABASE_URL: 'x', SNAPSHOT_SCHEDULER: 'maybe' })).toThrow(/SNAPSHOT_SCHEDULER/);
  });

  it('defaults to production behaviour on Vercel, even without NODE_ENV', () => {
    const vercel = { VERCEL: '1', DATABASE_URL: 'postgres://x' };
    expect(() => validateEnv(vercel)).toThrow(/SESSION_SECRET/);
    expect(validateEnv({ ...vercel, SESSION_SECRET: 'x'.repeat(32) })).toMatchObject({
      NODE_ENV: 'production',
      SNAPSHOT_SCHEDULER: false,
      RUN_MIGRATIONS_ON_START: false,
      DB_POOL_MAX: 5,
    });
  });

  it('refuses a non-production NODE_ENV on Vercel, which would enable the dev-only secret', () => {
    for (const NODE_ENV of ['development', 'test']) {
      expect(() => validateEnv({ VERCEL: '1', NODE_ENV })).toThrow(/NODE_ENV must be production on Vercel[^]*DATABASE_URL[^]*SESSION_SECRET/);
    }
  });

  it('runs migrations on start by default elsewhere', () => {
    expect(validateEnv({ DATABASE_URL: 'x' })).toMatchObject({ RUN_MIGRATIONS_ON_START: true, DB_POOL_MAX: 10 });
    // The daily job needs two connections at once, so a pool of one would hang it.
    expect(() => validateEnv({ DATABASE_URL: 'x', DB_POOL_MAX: '1' })).toThrow(/DB_POOL_MAX/);
    expect(validateEnv({ DATABASE_URL: 'x', DB_POOL_MAX: '2' }).DB_POOL_MAX).toBe(2);
  });

  it('rejects a non-numeric PORT', () => {
    expect(() => validateEnv({ DATABASE_URL: 'x', PORT: 'abc' })).toThrow(/PORT/);
  });

  it('splits CORS_ORIGINS on commas', () => {
    const env = validateEnv({
      DATABASE_URL: 'x',
      CORS_ORIGINS: 'https://a.com, https://b.com',
    });
    expect(env.CORS_ORIGINS).toEqual(['https://a.com', 'https://b.com']);
  });

  it('closes CORS by default in production', () => {
    const prod = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x'.repeat(32) };
    expect(validateEnv(prod).CORS_ORIGINS).toEqual([]);
    expect(validateEnv({ ...prod, CORS_ORIGINS: '  ' }).CORS_ORIGINS).toEqual([]);
  });

  describe('SESSION_SECRET / DEMO_MODE / TRUST_PROXY', () => {
    const prod = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x' };

    it('requires SESSION_SECRET in production', () => {
      expect(() => validateEnv(prod)).toThrow(/SESSION_SECRET/);
    });

    it('rejects a 31-character SESSION_SECRET in production', () => {
      expect(() => validateEnv({ ...prod, SESSION_SECRET: 'x'.repeat(31) })).toThrow(/SESSION_SECRET/);
      expect(validateEnv({ ...prod, SESSION_SECRET: 'x'.repeat(32) }).SESSION_SECRET).toBe('x'.repeat(32));
    });

    it('rejects the dev-only fallback secret in production', () => {
      expect(() => validateEnv({ ...prod, SESSION_SECRET: DEV_ONLY_SESSION_SECRET })).toThrow(/SESSION_SECRET/);
    });

    it('falls back to a dev-only secret outside production', () => {
      expect(validateEnv({ DATABASE_URL: 'x' }).SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
    });

    it('defaults DEMO_MODE and TRUST_PROXY to false and accepts true', () => {
      const d = validateEnv({ DATABASE_URL: 'x' });
      expect(d.DEMO_MODE).toBe(false);
      expect(d.TRUST_PROXY).toBe(false);
      const t = validateEnv({ DATABASE_URL: 'x', DEMO_MODE: 'true', TRUST_PROXY: 'true' });
      expect(t.DEMO_MODE).toBe(true);
      expect(t.TRUST_PROXY).toBe(true);
    });

    it('rejects non-boolean DEMO_MODE / TRUST_PROXY', () => {
      expect(() => validateEnv({ DATABASE_URL: 'x', DEMO_MODE: 'yes' })).toThrow(/DEMO_MODE/);
      expect(() => validateEnv({ DATABASE_URL: 'x', TRUST_PROXY: '1' })).toThrow(/TRUST_PROXY/);
    });
  });
});
