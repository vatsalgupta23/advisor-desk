// Runs before each e2e file is loaded. The e2e suite TRUNCATEs every table, so it must never
// fall back to the development database from .env: insist on an explicit DATABASE_URL.
if (!process.env.DATABASE_URL) {
  throw new Error('e2e tests need DATABASE_URL pointing at a throwaway Postgres database (tables are truncated).');
}
process.env.NODE_ENV = 'test';
