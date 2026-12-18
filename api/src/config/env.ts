export interface Env {
  NODE_ENV: 'development' | 'test' | 'production';
  DATABASE_URL: string;
  PORT: number;
  CORS_ORIGINS: string[];
  FMP_API_KEY?: string;
  PRICE_CACHE_SECONDS: number;
  DB_LOGGING: boolean;
}

const NODE_ENVS = ['development', 'test', 'production'] as const;
const DEV_DATABASE_URL = 'postgres://advisor:advisor@localhost:5433/advisor_desk';

function str(raw: Record<string, unknown>, key: string): string | undefined {
  const v = raw[key];
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  return s === '' ? undefined : s;
}

/** Validates and normalises process.env. Throws one Error listing every problem. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];

  const nodeEnvRaw = str(raw, 'NODE_ENV') ?? 'development';
  let nodeEnv: Env['NODE_ENV'] = 'development';
  if ((NODE_ENVS as readonly string[]).includes(nodeEnvRaw)) {
    nodeEnv = nodeEnvRaw as Env['NODE_ENV'];
  } else {
    errors.push(`NODE_ENV must be one of ${NODE_ENVS.join(', ')} (got "${nodeEnvRaw}")`);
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

  const dbLoggingRaw = (str(raw, 'DB_LOGGING') ?? 'false').toLowerCase();
  if (dbLoggingRaw !== 'true' && dbLoggingRaw !== 'false') {
    errors.push(`DB_LOGGING must be "true" or "false" (got "${dbLoggingRaw}")`);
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
  };
}
