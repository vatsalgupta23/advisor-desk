# Production Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Advisor Desk safe to deploy: lint, type-check, migrations, env validation, API and web security hardening, CI/CD and Dependabot. No user-visible features change.

**Architecture:** API (NestJS) gets a `config/env.ts` validator, TypeORM migrations via a standalone `data-source.ts`, security middleware in `main.ts`, and a GraphQL depth limit. Web (Next.js) gets a `proxy.ts` that sets a per-request CSP nonce plus static headers in `next.config.ts`. GitHub Actions runs everything on PRs and pushes to `main`.

**Tech Stack:** Node 22, NestJS 11, TypeORM 0.3, Next.js 16, ESLint 9 flat config + typescript-eslint, helmet, @nestjs/throttler, graphql-depth-limit, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-17-production-ready-design.md` (section "PR 1").

## Global Constraints
- Branch `feature/production-foundation`; one PR, squash-merged after CI is green.
- Node 22 in CI (`actions/setup-node` `node-version: 22`), `npm ci` in both `api` and `web`.
- Every third-party action pinned to a full commit SHA with the version in a trailing comment.
- Workflow `permissions:` default `contents: read`; widen per job only where needed.
- `npm audit --audit-level=high` must pass in both packages.
- No secrets in the repo; `.env.example` files document every variable.
- Production (`NODE_ENV=production`) must refuse to start without `DATABASE_URL`; GraphiQL off and CORS closed in production.

## Review Focus
1. API started with `NODE_ENV=production` and no `DATABASE_URL` → exits non-zero with a message naming the missing variable (Task 2 test).
2. A deeply nested GraphQL query (depth > 8) → rejected with a validation error, not executed (Task 4 test).
3. Over-long strings (name of 10 000 chars, email > 254) → `BAD_USER_INPUT`, not a DB error (Task 4 test).
4. Fresh database + `npm run migration:run` → schema matches entities (CI runs `migration:run` then `migration:show` shows nothing pending; Task 3).
5. Web page loads with CSP enforced: Next.js inline scripts carry the nonce, so no CSP violations in the console (Task 5 manual check + header test).

---

### Task 1: Lint and type-check scripts

**Files:**
- Create: `api/eslint.config.mjs`, `web/eslint.config.mjs`
- Modify: `api/package.json`, `web/package.json`

**Interfaces:**
- Produces: `npm run lint` and `npm run typecheck` in both packages (CI calls these exact names).

- [ ] **Step 1:** Install dev deps: `api`: `eslint @eslint/js typescript-eslint`; `web`: `eslint eslint-config-next`.
- [ ] **Step 2:** `api/eslint.config.mjs`: `tseslint.config(js.configs.recommended, ...tseslint.configs.recommended)`, ignore `dist`, allow `@typescript-eslint/no-explicit-any` as warn. `web/eslint.config.mjs`: Next's flat config (`eslint-config-next`), ignore `.next`.
- [ ] **Step 3:** Scripts — api: `"lint": "eslint src"`, `"typecheck": "tsc --noEmit -p tsconfig.json"`; web: `"lint": "eslint ."`, `"typecheck": "tsc --noEmit"`.
- [ ] **Step 4:** Run `npm run lint && npm run typecheck` in both; fix every error. Expected: exit 0.
- [ ] **Step 5:** Commit `chore: add ESLint and type-check scripts`.

### Task 2: Environment validation

**Files:**
- Create: `api/src/config/env.ts`, `api/src/config/env.spec.ts`
- Modify: `api/src/app.module.ts`, `api/.env.example` (fix port to 5433, add `NODE_ENV`, `CORS_ORIGINS`)

**Interfaces:**
- Produces: `validateEnv(raw: Record<string, unknown>): Env` where `Env = { NODE_ENV: 'development'|'test'|'production'; DATABASE_URL: string; PORT: number; CORS_ORIGINS: string[]; FMP_API_KEY?: string; PRICE_CACHE_SECONDS: number; DB_LOGGING: boolean }`. Passed as `ConfigModule.forRoot({ validate: validateEnv })`.

- [ ] **Step 1: Failing tests** in `env.spec.ts`:
  - `validateEnv({ NODE_ENV: 'production' })` throws an Error whose message contains `DATABASE_URL`.
  - `validateEnv({ DATABASE_URL: 'postgres://x' })` returns `NODE_ENV: 'development'`, `PORT: 4000`, `PRICE_CACHE_SECONDS: 60`, `DB_LOGGING: false`, `CORS_ORIGINS: ['http://localhost:3000']`.
  - `validateEnv({ DATABASE_URL: 'x', PORT: 'abc' })` throws mentioning `PORT`.
  - `CORS_ORIGINS: 'https://a.com, https://b.com'` → `['https://a.com','https://b.com']`.
- [ ] **Step 2:** `npx jest src/config` → FAIL (module not found).
- [ ] **Step 3:** Implement with plain checks (no new dependency). In development `DATABASE_URL` defaults to `postgres://advisor:advisor@localhost:5433/advisor_desk`; in production it is required.
- [ ] **Step 4:** `npx jest src/config` → PASS.
- [ ] **Step 5:** Commit `feat(api): validate environment at startup`.

### Task 3: TypeORM migrations

**Files:**
- Create: `api/src/data-source.ts`, `api/src/migrations/<timestamp>-Init.ts`
- Modify: `api/src/app.module.ts` (`synchronize: false`, `migrations: [__dirname + '/migrations/*.{ts,js}']`, `migrationsRun: true`), `api/src/seed.ts` (use `AppDataSource`, no `synchronize`), `api/package.json`, `README.md` (run step)

**Interfaces:**
- Produces: `export const AppDataSource: DataSource` from `data-source.ts`; scripts `migration:generate` (`typeorm-ts-node-commonjs migration:generate -d src/data-source.ts src/migrations/$npm_config_name`), `migration:run`, `migration:show`.

- [ ] **Step 1:** Write `data-source.ts` (entities: Client, Holding, FounderProfile; `synchronize: false`; reads `DATABASE_URL` via `dotenv`).
- [ ] **Step 2:** Against an empty DB (`docker compose down -v && docker compose up -d`), run `npm run migration:generate --name=Init`. Expected: one migration with `CREATE TYPE`, three `CREATE TABLE`s, the unique index on `(clientId, ticker)`.
- [ ] **Step 3:** `npm run migration:run` then `npm run migration:show` → `[X] Init`, nothing pending. `npm run seed` succeeds.
- [ ] **Step 4:** `npm test` still passes.
- [ ] **Step 5:** Commit `feat(api): replace synchronize with migrations`.

### Task 4: API hardening

**Files:**
- Create: `api/src/common/limits.spec.ts`
- Modify: `api/src/main.ts`, `api/src/app.module.ts`, `api/src/clients/dto/create-client.input.ts`, `api/src/holdings/dto/add-holding.input.ts`, `api/src/founders/founder.models.ts`

**Interfaces:**
- Consumes: `Env` from Task 2 (`CORS_ORIGINS`, `NODE_ENV`).
- Produces: a `ThrottlerGuard` subclass `GqlThrottlerGuard` in `api/src/common/gql-throttler.guard.ts` (reads `req`/`res` from the GraphQL context); PR 2 reuses it for sign-in limits.

- [ ] **Step 1: Failing tests** (`limits.spec.ts`, using `class-validator`'s `validate` directly):
  - `CreateClientInput` with `name` of 201 chars → error on `name`; `email` of 255 chars → error on `email`.
  - `UpsertFounderProfileInput` with `companyName` of 201 chars → error; `totalShares` of 2 000 000 001 → error; `monthlyBurn: -1` → error.
  - `AddHoldingInput` with `shares: 1e13` → error.
- [ ] **Step 2:** `npx jest src/common` → FAIL.
- [ ] **Step 3:** Add `@MaxLength(200)` to names, `@MaxLength(254)` to email, `@Max(1e12)` to money/share floats, `@Max(2_000_000_000)` to int shares, `@Min(0)` to cash/burn, `@Max(600)` to month counts.
- [ ] **Step 4:** `npx jest` → PASS.
- [ ] **Step 5:** In `main.ts`: `app.use(helmet({ contentSecurityPolicy: isProd }))` (GraphiQL needs inline scripts in dev), `app.enableCors({ origin: env.CORS_ORIGINS })`, `app.enableShutdownHooks()`, body size limit 100kb. In `app.module.ts`: `graphiql: !isProd`, `introspection: !isProd`, `validationRules: [depthLimit(8)]`, `ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }])` with `GqlThrottlerGuard` as `APP_GUARD`; mutations get `@Throttle({ default: { limit: 30, ttl: 60_000 } })`.
- [ ] **Step 6:** Add a test in `limits.spec.ts` that builds the schema with `validationRules: [depthLimit(8)]` and checks `validate(schema, parse(<depth-9 query>), rules)` returns one error. Run → PASS.
- [ ] **Step 7:** `npm run build && npm run lint && npm test` → exit 0. Commit `feat(api): security headers, rate limits, input limits, depth limit`.

### Task 5: Web security headers

**Files:**
- Create: `web/proxy.ts`, `web/next.config.ts`, `web/app/fonts.ts`
- Modify: `web/app/layout.tsx` (drop Google Fonts `<link>`s, use `next/font/google` Public Sans so the CSP needs no external origins), `web/.env.example`

**Interfaces:**
- Produces: response header `x-nonce` read in `layout.tsx` via `headers()`; any later `<Script>` must pass `nonce`.

- [ ] **Step 1:** `proxy.ts`: generate `nonce = btoa(crypto.randomUUID())`; set `Content-Security-Policy` to `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` (+ `'unsafe-eval'` in `script-src` only when `NODE_ENV=development`); pass the nonce on as a request header `x-nonce`. Matcher excludes `_next/static`, `_next/image`, `favicon.ico`.
- [ ] **Step 2:** `next.config.ts` `headers()` for `/:path*`: `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()`, `X-Frame-Options: DENY`; `poweredByHeader: false`.
- [ ] **Step 3:** `npm run build && npm start`, then `curl -sI http://localhost:3000` → shows all six headers and a CSP containing `nonce-`. Load `/` and a client page in the browser: no CSP errors in the console, forms still submit.
- [ ] **Step 4:** Commit `feat(web): CSP with nonces and security headers`.

### Task 6: CI/CD, Dependabot, SECURITY.md

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/codeql.yml`, `.github/workflows/dependency-review.yml`, `.github/dependabot.yml`, `SECURITY.md`
- Modify: `README.md` (CI badge, migration step)

**Interfaces:**
- Consumes: `lint`, `typecheck`, `test`, `build`, `migration:run`, `migration:show` scripts from Tasks 1–3.

- [ ] **Step 1:** `ci.yml`, on `pull_request` and `push: branches: [main]`, `concurrency` cancels superseded runs. Jobs:
  - `api`: Postgres 16 service (`advisor`/`advisor`/`advisor_desk`, port 5432), `DATABASE_URL` env, steps `npm ci` → `lint` → `typecheck` → `migration:run` → `migration:show` (fail if pending) → `test` → `build` → `npm audit --audit-level=high --omit=dev`.
  - `web`: `npm ci` → `lint` → `typecheck` → `build` (`API_URL` dummy) → `npm audit --audit-level=high --omit=dev`.
  - `secrets`: gitleaks action on full history (`fetch-depth: 0`).
  Both package jobs use `working-directory` and `cache: npm` with the matching lock file.
- [ ] **Step 2:** `codeql.yml`: `javascript-typescript`, on PR, push to main, weekly cron; `permissions: security-events: write`. `dependency-review.yml`: on PR, `fail-on-severity: high`.
- [ ] **Step 3:** `dependabot.yml`: weekly for `npm` in `/api`, `npm` in `/web`, `github-actions` in `/`; group minor/patch updates.
- [ ] **Step 4:** Pin each action (`actions/checkout`, `actions/setup-node`, `github/codeql-action/*`, `actions/dependency-review-action`, `gitleaks/gitleaks-action`) to the SHA of its latest release via `gh api repos/<owner>/<repo>/git/ref/tags/<tag>`.
- [ ] **Step 5:** `SECURITY.md`: supported versions (main), how to report (GitHub private vulnerability reporting), what's in scope, response time.
- [ ] **Step 6:** Push the branch, open the PR; all checks green. Fix any failures before asking for merge.
- [ ] **Step 7:** Commit `ci: add CI, CodeQL, dependency review, Dependabot and SECURITY.md`.
