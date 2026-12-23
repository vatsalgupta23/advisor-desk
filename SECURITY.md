# Security Policy

## Supported versions

Only the `main` branch is supported. Fixes land there; there are no maintained release branches.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting: on the repository, go to **Security → Report a vulnerability**. Include what you found, how to reproduce it, and the impact you expect.

## Scope

In scope: the GraphQL API (`api/`), the Next.js web app (`web/`), their configuration, and the CI workflows in `.github/`.

Out of scope: findings that need a compromised machine or stolen credentials, denial of service through sheer traffic volume, and issues in third-party services (Financial Modeling Prep, GitHub, hosting providers) that belong to those vendors.

## Response time

This is a personal project maintained on a best-effort basis. I'll acknowledge reports and work on fixes as quickly as I can. You will be credited in the fix unless you prefer not to be.

## Authentication and access control

- **Passwords** are hashed with scrypt (N=16384, r=8, p=1, 16-byte random salt) and compared in constant time. Length is 12 to 128 characters.
- **Sessions** use a random 32-byte token. The database stores only its SHA-256 hash. The cookie carries the token plus an HMAC-SHA256 signature made with `SESSION_SECRET`, so forged or tampered cookies are rejected before any lookup.
- **The cookie** is `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` in production (named `__Host-advisor_session` there). Sessions expire after 7 days. Signing out revokes the session on the server.
- **Per-advisor scoping.** Every query and mutation is limited to the signed-in advisor's data. Asking for another advisor's client, holding or founder profile returns "not found".
- **Bad credentials** get the same message for an unknown email and a wrong password.
- **Rate limits** (per minute): sign-in 5, sign-up 3 and demo sign-in 10 per client IP; writes 60 per signed-in advisor, so advisors behind one shared IP don't use up each other's limit. These limits are kept in memory by each API instance, so running several instances multiplies them.
- **Planning-tool writes.** Notes, tasks, target allocations and CSV import follow the same rules: every operation checks that the client belongs to the signed-in advisor (otherwise "not found"), every input has a length or range limit, and writes that depend on a client's state run in a database transaction. Other writes are limited to 60 per minute per advisor. `previewHoldingsImport` and `importHoldings` are limited to 10 per minute.
- **Import and request size limits.** A CSV import is at most 100,000 characters and 500 rows. It is all or nothing: if any row is invalid, nothing is written. The API caps the GraphQL query document at 10,000 characters (the CSV travels as a variable, not in the query) and the JSON request body at 512 KB. The web app also rejects files over 100 KB before sending them.
- **Daily snapshots.** The snapshot job writes one row per client per UTC day and updates that row if it runs again. It takes no user input. With several API instances the unique index keeps one row per day.
- **Per-account sign-in limit.** After 10 sign-in attempts for one email within 15 minutes, further attempts for that email get `TOO_MANY_REQUESTS` for the rest of the window, even with the right password, and no password check runs. A successful sign-in resets the count. Unknown emails are counted the same way, so the limit doesn't reveal which emails have accounts. The count lives in Postgres (shared by all API instances) and is keyed by an HMAC of the email, never the email itself.
- **The demo** account is an ordinary advisor with no usable password. Its sign-in only works when `DEMO_MODE=true`, and only while the account has no password. Nobody can sign up with the demo email or the legacy placeholder email (`legacy@advisor-desk.local`), even before those accounts exist.
- **Client IP.** Rate limits rely on the real visitor IP. The API reads `X-Forwarded-For` only when `TRUST_PROXY=true`, and the web app forwards a visitor IP only when `TRUST_PROXY_HEADERS=true`. `TRUST_PROXY=true` is safe only when the API is **not publicly reachable** (private network, behind the web app), because otherwise the header can be spoofed.
- **On Vercel** the API has no public route, and the daily job is a private function only Vercel's scheduler can call. The API endpoint it uses (`/internal/daily-job`) needs a token derived from `SESSION_SECRET`. A missing `NODE_ENV` there counts as production, so the dev-only session secret is never used.
- **Production** refuses to start without a `SESSION_SECRET` of at least 32 characters.

### Not implemented yet

Password reset, multi-factor authentication and email verification. Someone who knows an advisor's email can keep that account locked by spending 10 attempts every 15 minutes; there is no unlock flow other than waiting.

## Dependency overrides and known advisories

The API's `package.json` uses npm `overrides` to force patched versions of two packages that `@nestjs/graphql` 13 pins exactly:

- `ws` 8.23.0
- `@graphql-tools/utils` 12.1.0

The web app overrides `zod` to 4.6.7, because `@vercel/schedules` brings in an older version with a known advisory.

`npm audit --audit-level=high` runs in CI for both packages.

### Known accepted advisories

None. The moderate `glob` / `minimatch` advisories that came with TypeORM 0.3 went away with the move to TypeORM 1.x.
