import { validateEnv } from './env';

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
    const env = validateEnv({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x' });
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(validateEnv({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x', CORS_ORIGINS: '  ' }).CORS_ORIGINS).toEqual([]);
  });
});
