export interface Env {
  NODE_ENV: 'development' | 'test' | 'production';
  DATABASE_URL: string;
  PORT: number;
  CORS_ORIGINS: string[];
  FMP_API_KEY?: string;
  PRICE_CACHE_SECONDS: number;
  DB_LOGGING: boolean;
  SESSION_SECRET: string;
  DEMO_MODE: boolean;
  TRUST_PROXY: boolean;
  SNAPSHOT_SCHEDULER: boolean;
  RUN_MIGRATIONS_ON_START: boolean;
  DB_POOL_MAX: number;
}

const NODE_ENVS = ['development', 'test', 'production'] as const;
const DEV_DATABASE_URL = 'postgres://advisor:advisor@localhost:5433/advisor_desk';
// Used ONLY when NODE_ENV is not production. Never rely on this for a deployed environment.
export const DEV_ONLY_SESSION_SECRET = 'dev-only-session-secret-change-me-0000';
const MIN_SESSION_SECRET_LENGTH = 32;

function str(raw: Record<string, unknown>, key: string): string | undefined {
  const v = raw[key];
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  return s === '' ? undefined : s;
}

/** Validates and normalises process.env. Throws one Error listing every problem. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];

  // Vercel sets VERCEL=1 at build and run time. A deployment there is never a development environment, so a
  // missing or non-production NODE_ENV must not enable the dev-only session secret or the query editor.
  const onVercel = str(raw, 'VERCEL') === '1';

  const nodeEnvRaw = str(raw, 'NODE_ENV') ?? (onVercel ? 'production' : 'development');
  let nodeEnv: Env['NODE_ENV'] = 'development';
  if ((NODE_ENVS as readonly string[]).includes(nodeEnvRaw)) {
    nodeEnv = nodeEnvRaw as Env['NODE_ENV'];
  } else {
    errors.push(`NODE_ENV must be one of ${NODE_ENVS.join(', ')} (got "${nodeEnvRaw}")`);
  }
  if (onVercel && nodeEnv !== 'production') {
    errors.push(`NODE_ENV must be production on Vercel, or unset (got "${nodeEnvRaw}")`);
    nodeEnv = 'production'; // so the production-only checks below are reported too
  }

  let databaseUrl = str(raw, 'DATABASE_URL');
  if (!databaseUrl) {
    if (nodeEnv === 'production') errors.push('DATABASE_URL is required in production');
    else databaseUrl = DEV_DATABASE_URL;
  }

  const int = (key: string, fallback: number, min: number, max: number): number => {
    const v = str(raw, key);
    if (v === undefined) return fallback;
    const n = Number(v);
    if (!/^\d+$/.test(v) || n < min || n > max) {
      errors.push(`${key} must be an integer between ${min} and ${max} (got "${v}")`);
      return fallback;
    }
    return n;
  };

  const port = int('PORT', 4000, 1, 65535);
  const priceCache = int('PRICE_CACHE_SECONDS', 60, 0, 86400);
  // Per instance. Vercel can run several instances at once, so each one keeps a small pool.
  // At least 2: the daily job holds its lock on one connection while it works on another.
  const dbPoolMax = int('DB_POOL_MAX', onVercel ? 5 : 10, 2, 100);

  const dbLoggingRaw = (str(raw, 'DB_LOGGING') ?? 'false').toLowerCase();
  if (dbLoggingRaw !== 'true' && dbLoggingRaw !== 'false') {
    errors.push(`DB_LOGGING must be "true" or "false" (got "${dbLoggingRaw}")`);
  }

  const bool = (key: string, fallback = 'false'): boolean => {
    const v = (str(raw, key) ?? fallback).toLowerCase();
    if (v !== 'true' && v !== 'false') errors.push(`${key} must be "true" or "false" (got "${v}")`);
    return v === 'true';
  };
  const demoMode = bool('DEMO_MODE');
  const trustProxy = bool('TRUST_PROXY');
  // Hourly in-process daily snapshot. Vercel instances don't stay up, so a Vercel schedule does it there.
  const snapshotScheduler = bool('SNAPSHOT_SCHEDULER', onVercel ? 'false' : 'true');
  // On Vercel the production build applies migrations, once, before the new version goes live.
  const runMigrations = bool('RUN_MIGRATIONS_ON_START', onVercel ? 'false' : 'true');

  let sessionSecret = str(raw, 'SESSION_SECRET');
  if (nodeEnv === 'production') {
    if (!sessionSecret) errors.push('SESSION_SECRET is required in production');
    else if (sessionSecret.length < MIN_SESSION_SECRET_LENGTH)
      errors.push(`SESSION_SECRET must be at least ${MIN_SESSION_SECRET_LENGTH} characters in production`);
    else if (sessionSecret === DEV_ONLY_SESSION_SECRET)
      errors.push('SESSION_SECRET must not be the published dev-only value in production');
  } else if (!sessionSecret) {
    sessionSecret = DEV_ONLY_SESSION_SECRET;
  }

  // Closed by default in production (no browser origins); open to the local web app elsewhere.
  const corsDefault = nodeEnv === 'production' ? '' : 'http://localhost:3000';
  const corsOrigins = (str(raw, 'CORS_ORIGINS') ?? corsDefault)
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration:\n - ${errors.join('\n - ')}`);
  }

  return {
    NODE_ENV: nodeEnv,
    DATABASE_URL: databaseUrl as string,
    PORT: port,
    CORS_ORIGINS: corsOrigins,
    FMP_API_KEY: str(raw, 'FMP_API_KEY'),
    PRICE_CACHE_SECONDS: priceCache,
    DB_LOGGING: dbLoggingRaw === 'true',
    SESSION_SECRET: sessionSecret as string,
    DEMO_MODE: demoMode,
    TRUST_PROXY: trustProxy,
    SNAPSHOT_SCHEDULER: snapshotScheduler,
    RUN_MIGRATIONS_ON_START: runMigrations,
    DB_POOL_MAX: dbPoolMax,
  };
}
