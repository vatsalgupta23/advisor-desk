# Advisor Accounts Implementation Plan

**Goal:** Advisors sign up and sign in; each advisor sees and changes only their own clients; visitors can try a seeded demo account with one click.

**Architecture:** The API owns identity. `signUp`/`signIn`/`demoSignIn` mutations return a signed opaque session token; the API stores only its SHA-256 hash in a `session` table. Next.js keeps the token in an HttpOnly cookie and forwards it as `Authorization: Bearer <token>` on every server-to-server GraphQL call. A global `AuthGuard` resolves the advisor for every operation except those marked `@Public()`, and every service method takes `advisorId` and scopes its queries by it. Another advisor's record is reported as "not found".

**Tech Stack:** NestJS 11, TypeORM 0.3 migrations, Node `crypto` (scrypt, HMAC-SHA256, randomBytes), @nestjs/throttler 6, Next.js 16 Server Actions and `cookies()`, Jest + a real Postgres for e2e tests.

**Spec:** `docs/specs/2026-12-17-production-ready-design.md` (section "PR 2").

## Global Constraints
- Branch `feature/advisor-accounts`; one PR, squash-merged after CI is green. No attribution lines in commits or PR text.
- Passwords: scrypt (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte key), stored as `scrypt$16384$8$1$<salt b64url>$<key b64url>`; compare with `timingSafeEqual`. Length 12–128 characters.
- Session token: 32 random bytes, base64url. Cookie value `<token>.<HMAC-SHA256(token, SESSION_SECRET) base64url>`. DB stores `sha256(token)` hex only. Sessions expire 7 days after creation; expired rows are rejected and deleted on lookup.
- Cookie: name `__Host-advisor_session` in production, `advisor_session` otherwise; `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production, `Max-Age` 7 days.
- `SESSION_SECRET` required in production (≥ 32 characters); development/test fall back to a fixed dev-only value. `DEMO_MODE` (`true`/`false`, default `false`). `TRUST_PROXY` (`true`/`false`, default `false`).
- Error codes: unauthenticated → `UNAUTHENTICATED` (HTTP 401). Another advisor's client, holding or founder profile → `NOT_FOUND`. Bad credentials → `UNAUTHENTICATED` with the message `Email or password is incorrect.` for both an unknown email and a wrong password.
- Rate limits (per tracker, 60 000 ms window): `signIn` 5, `signUp` 3, `demoSignIn` 10; existing mutation limit 60 stays.
- The demo is an ordinary advisor (`demo@advisor-desk.app`) with no extra privileges and no usable password; `demoSignIn` returns `NOT_FOUND` unless `DEMO_MODE=true`.
- Never log passwords, tokens or cookie values.

## Review Focus
1. Advisor A requests advisor B's client by id, adds a holding to it, removes B's holding, or upserts B's founder profile → `NOT_FOUND`, B's data unchanged (Task 3 e2e).
2. A forged or tampered cookie (bad HMAC, unknown token, expired session) → `UNAUTHENTICATED`, never a server error (Task 2 e2e).
3. Sixth `signIn` within a minute from the same client IP → `TOO_MANY_REQUESTS`, even though all calls come through the Next.js server (Task 2 e2e with `X-Forwarded-For` and `TRUST_PROXY=true`).
4. Two advisors each create a client with the same email → both succeed; the same advisor twice → `CONFLICT` (Task 3 e2e).
5. Signed-out visitor opens `/` or `/clients/<id>` → redirected to `/sign-in`; after signing out, the old cookie no longer works (Task 5 manual check + Task 2 e2e).

---

### Task 1: Advisor and session data model, crypto helpers, env

**Files:**
- Create: `api/src/auth/advisor.entity.ts`, `api/src/auth/session.entity.ts`, `api/src/auth/password.ts`, `api/src/auth/password.spec.ts`, `api/src/auth/session-token.ts`, `api/src/auth/session-token.spec.ts`, `api/src/migrations/<ts>-AdvisorAccounts.ts`
- Modify: `api/src/clients/client.entity.ts`, `api/src/config/env.ts`, `api/src/config/env.spec.ts`, `api/src/data-source.ts`, `api/.env.example`

**Interfaces:**
- Produces: `Advisor { id: uuid; email: string (unique, lower-cased); name: string; passwordHash: string | null; createdAt }` (GraphQL type exposes `id`, `email`, `name` only). `Session { id: uuid; tokenHash: string (unique); advisorId; expiresAt; createdAt }`. `Client.advisorId: string` (not null) with `ManyToOne(Advisor, onDelete CASCADE)`; unique index on `(advisorId, email)` replaces the unique on `email`.
- `hashPassword(plain: string): Promise<string>`, `verifyPassword(plain: string, stored: string | null): Promise<boolean>` (returns false for `null` after doing a dummy hash, to keep timing even).
- `createSessionToken(secret: string): { cookieValue: string; tokenHash: string }`, `readSessionToken(cookieValue: string, secret: string): { tokenHash: string } | null` (null on missing dot, bad base64url, wrong length or HMAC mismatch).
- `Env` gains `SESSION_SECRET: string`, `DEMO_MODE: boolean`, `TRUST_PROXY: boolean`.

- [ ] **Step 1: Failing tests.** `password.spec.ts`: hash ≠ plain and starts with `scrypt$16384$8$1$`; verify true for right password, false for wrong, false for `null`; two hashes of the same password differ. `session-token.spec.ts`: round trip returns the same `tokenHash`; flipping one character of the token or the HMAC → null; `'abc'` → null; a token signed with another secret → null; `tokenHash` is 64 hex chars and is not contained in `cookieValue`. `env.spec.ts`: production without `SESSION_SECRET` throws naming it; production with a 31-char secret throws; development without it returns a non-empty default; `DEMO_MODE`/`TRUST_PROXY` default `false`, accept `true`.
- [ ] **Step 2:** `npx jest src/auth src/config` → FAIL.
- [ ] **Step 3:** Implement the helpers and env fields (plain checks, no new dependencies).
- [ ] **Step 4:** `npx jest src/auth src/config` → PASS.
- [ ] **Step 5:** Entities + migration. The migration creates `advisor` and `session`, inserts one placeholder advisor `legacy@advisor-desk.local` (name `Legacy data`, `passwordHash` NULL, so it can't sign in), adds `client.advisorId` nullable, backfills existing clients to the placeholder, sets it NOT NULL, adds the FK, drops the `email` unique, and adds the `(advisorId, email)` unique index. `down()` reverses it. Generate the schema parts with `npm run migration:generate -- src/migrations/AdvisorAccounts` against a throwaway DB on port 5434 that already has `Init` applied, then hand-add the backfill. Verify: `migration:run` on a DB seeded with the old seed succeeds, `migration:show` shows nothing pending, a second generate finds no changes.
- [ ] **Step 6:** `npm test`, `npm run lint`, `npm run typecheck` → green. Commit `feat(api): advisor and session model with password and token helpers`.

### Task 2: Authentication API

**Files:**
- Create: `api/src/auth/auth.module.ts`, `api/src/auth/auth.service.ts`, `api/src/auth/auth.resolver.ts`, `api/src/auth/auth.guard.ts`, `api/src/auth/public.decorator.ts`, `api/src/auth/current-advisor.decorator.ts`, `api/src/auth/dto/sign-up.input.ts`, `api/src/auth/dto/sign-in.input.ts`, `api/src/auth/auth.models.ts`, `api/test/jest-e2e.json`, `api/test/setup.ts`, `api/test/auth.e2e-spec.ts`
- Modify: `api/src/app.module.ts`, `api/src/main.ts`, `api/src/common/gql-throttler.guard.ts`, `api/src/common/format-error.ts` (+ spec), `api/src/graphql-context.ts`, `api/package.json`

**Interfaces:**
- Consumes: Task 1 helpers and entities.
- Produces (GraphQL): `signUp(input: SignUpInput { name 2–200, email ≤254, password 12–128 }): AuthPayload`, `signIn(input: SignInInput { email ≤254, password 1–128 }): AuthPayload`, `demoSignIn: AuthPayload`, `signOut: Boolean`, `me: Advisor`, `authConfig: AuthConfig { demoEnabled: Boolean }`. `AuthPayload { token: String!, advisor: Advisor!, expiresAt: DateTime! }` where `token` is the cookie value. Public: `signUp`, `signIn`, `demoSignIn`, `authConfig`.
- Produces (Nest): `@Public()`, `@CurrentAdvisor()` param decorator returning the `Advisor`; `AuthService.resolve(cookieValue: string): Promise<Advisor | null>`; `GqlContext.advisor?: Advisor`.
- e2e harness: `createTestApp(env?: Partial<Record<string,string>>): Promise<{ app: INestApplication; gql: (query: string, variables?: object, token?: string, headers?: Record<string,string>) => Promise<{ data?: any; errors?: any[] }> }>` and `resetDatabase()` (TRUNCATE advisor, session, client, holding, founder_profile CASCADE) in `api/test/setup.ts`. Script `"test:e2e": "jest --config test/jest-e2e.json --runInBand"`; e2e uses `DATABASE_URL` from the environment.

- [ ] **Step 1: Failing e2e tests** (`auth.e2e-spec.ts`): sign up returns a token and `me` with it returns the advisor; email is stored lower-cased; duplicate sign-up → `CONFLICT`; sign-in with right password returns a new token, wrong password and unknown email both → `UNAUTHENTICATED` with `Email or password is incorrect.`; `clients` without a token → `UNAUTHENTICATED`; tampered token, token signed with another secret, and an expired session (update `expiresAt` in the DB) → `UNAUTHENTICATED`, and the expired row is deleted; `signOut` then `me` with the same token → `UNAUTHENTICATED`; with `TRUST_PROXY=true`, six `signIn` calls with `X-Forwarded-For: 203.0.113.7` → the sixth is `TOO_MANY_REQUESTS` while a call with `X-Forwarded-For: 203.0.113.8` still gets `UNAUTHENTICATED`; `demoSignIn` with `DEMO_MODE` unset → `NOT_FOUND`; `authConfig.demoEnabled` reflects `DEMO_MODE`.
- [ ] **Step 2:** Run against a throwaway DB (`docker run -d --rm --name advisor-desk-e2e ... -p 5434:5432 postgres:16`, migrations run on app boot) → FAIL.
- [ ] **Step 3:** Implement. `AuthGuard` (APP_GUARD, registered before the throttler guard so `@CurrentAdvisor` is set) reads `Authorization: Bearer`, calls `AuthService.resolve`, attaches the advisor to the GraphQL context, throws `UnauthorizedException` unless the handler or class is `@Public()`. `format-error.ts` maps 401 → `UNAUTHENTICATED`. `GqlThrottlerGuard.getRequestResponse` branches on `context.getType()` and falls back to `super` for HTTP. `main.ts`: `app.set('trust proxy', 1)` when `TRUST_PROXY`. Field resolvers are not guarded separately (the root operation already is).
- [ ] **Step 4:** e2e → PASS; `npm test`, lint, typecheck, build → green. Commit `feat(api): sign-up, sign-in, sessions and auth guard`.

### Task 3: Per-advisor data scoping

**Files:**
- Modify: `api/src/clients/clients.service.ts`, `api/src/clients/clients.resolver.ts`, `api/src/clients/dto/create-client.input.ts` (if needed), `api/src/holdings/holdings.service.ts`, `api/src/founders/founders.service.ts`, `api/src/founders/founders.resolver.ts`, `api/src/founders/client-founder.resolver.ts`
- Create: `api/test/scoping.e2e-spec.ts`

**Interfaces:**
- Consumes: `@CurrentAdvisor()` from Task 2.
- Produces: `ClientsService.findAll(advisorId)`, `findOne(advisorId, id)`, `create(advisorId, input)`, `setType(advisorId, id, type)`; `HoldingsService.add(advisorId, input)`, `remove(advisorId, id)` (deletes only when the holding's client belongs to the advisor, in one query); `FoundersService.upsert(advisorId, input)`.

- [ ] **Step 1: Failing e2e tests:** advisors A and B each sign up; B creates a client with a holding and a founder profile. A's `clients` does not include it; A's `client(id)`, `addHolding`, `removeHolding` and `upsertFounderProfile` on B's ids → `NOT_FOUND`, and B's data is unchanged (re-read as B). A and B can each create a client with email `same@example.com`; A creating it twice → `CONFLICT`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Thread `advisorId` through every resolver and service; all reads and writes filter by it. `upsertFounderProfile` and `addHolding` (which may update an existing row) run inside a transaction so concurrent requests can't double-insert.
- [ ] **Step 4:** All e2e + unit tests, lint, typecheck, build → green. Commit `feat(api): scope every query and mutation to the signed-in advisor`.

### Task 4: Demo account and reset

**Files:**
- Modify: `api/src/seed.ts` (becomes the demo seed), `api/package.json`, `api/src/auth/auth.service.ts`
- Create: `api/src/demo/demo-data.ts`, `api/test/demo.e2e-spec.ts`

**Interfaces:**
- Produces: `seedDemoData(manager: EntityManager): Promise<Advisor>` — inside one transaction, upserts the demo advisor (`demo@advisor-desk.app`, name `Demo Advisor`, `passwordHash` NULL), deletes only that advisor's clients (cascades to holdings/founder profiles) and sessions, then inserts the four existing demo clients for it. Scripts: `"seed"` and `"demo:reset"` both run it; `seed` keeps the production guard from PR 1 (`ALLOW_SEED_IN_PRODUCTION`), `demo:reset` runs in production only when `DEMO_MODE=true`.
- `demoSignIn` creates a normal session for the demo advisor (rejects with `NOT_FOUND` when `DEMO_MODE` is off or the demo advisor doesn't exist).

- [ ] **Step 1: Failing e2e tests:** with `DEMO_MODE=true` and demo data seeded, `demoSignIn` returns a token whose `clients` lists the four demo clients; another advisor's clients survive `seedDemoData`; running it twice leaves exactly four demo clients; `signIn` as `demo@advisor-desk.app` with any password → `UNAUTHENTICATED`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** green. Commit `feat(api): demo advisor with one-click sign-in and reset script`.

### Task 5: Web sign-in, sign-up, sign-out and session forwarding

**Files:**
- Create: `web/lib/session.ts`, `web/app/sign-in/page.tsx`, `web/app/sign-up/page.tsx`, `web/app/auth-actions.ts`, `web/components/SignInForm.tsx`, `web/components/SignUpForm.tsx`, `web/components/SignOutButton.tsx`, `web/components/DemoButton.tsx`
- Modify: `web/lib/graphql.ts`, `web/lib/queries.ts`, `web/app/layout.tsx`, `web/app/page.tsx`, `web/app/clients/[id]/page.tsx`, `web/app/clients/new/page.tsx`, `web/app/actions.ts`, `web/proxy.ts`, `web/app/globals.css`, `web/.env.example`

**Interfaces:**
- Consumes: Task 2 GraphQL operations; cookie rules from Global Constraints.
- Produces: `getSessionCookie(): Promise<string | undefined>`, `setSessionCookie(value: string, expiresAt: Date)`, `clearSessionCookie()` in `lib/session.ts` (server-only). `gql()` adds `Authorization: Bearer <cookie>` when present and `X-Forwarded-For: <client IP from the incoming request's x-forwarded-for or x-real-ip>`; on `UNAUTHENTICATED` from an authenticated call it throws `GraphQLRequestError` with code `UNAUTHENTICATED`, and pages/actions turn that into `redirect('/sign-in')`.
- Server Actions `signIn`, `signUp`, `signOut`, `demoSignIn` in `auth-actions.ts` (return `FormState` errors like the existing actions; success sets the cookie and redirects to `/`).

- [ ] **Step 1:** `proxy.ts`: requests without the session cookie to any path except `/sign-in`, `/sign-up` and static assets are redirected to `/sign-in` (keep the CSP logic). Signed-in visitors to `/sign-in` or `/sign-up` go to `/`.
- [ ] **Step 2:** Sign-in and sign-up pages: a centered card in the existing visual style, labelled inputs with `autocomplete` (`email`, `current-password` / `new-password`), password `minLength=12` on sign-up, inline error text from the action, pending state on the button, link between the two pages, and a "Try the demo" button when `authConfig.demoEnabled`.
- [ ] **Step 3:** Layout: the client rail renders only when signed in and shows the advisor's name and a sign-out button; signed-out pages render without the rail.
- [ ] **Step 4:** Verify against a local API + throwaway DB (with `DEMO_MODE=true` and demo data): sign up, sign out, sign in, open a client, add and remove a holding, try the demo, confirm a second advisor sees none of the first advisor's clients, confirm `/` redirects to `/sign-in` when signed out, inspect the cookie flags in the browser. `npm run lint`, `npm run typecheck`, `npm run build` → green. Commit `feat(web): sign-in, sign-up, demo sign-in and session cookie`.

### Task 6: CI and docs

**Files:**
- Modify: `.github/workflows/ci.yml`, `README.md`, `SECURITY.md`, `api/.env.example`, `web/.env.example`

- [ ] **Step 1:** CI api job: add `SESSION_SECRET` (a 32+ char dummy value for CI only) to the job env; run `npm run test:e2e` after `npm test`; the smoke test signs up an advisor, then queries `{ me { email } clients { id } }` with the returned token and requires `"data":{"me"`. Keep everything else.
- [ ] **Step 2:** README: accounts and demo section (how to sign up locally, `npm run seed` creates the demo advisor, `DEMO_MODE=true` shows the demo button, `npm run demo:reset` for a scheduled reset), env var table updated, "No login yet" removed from Known limits, e2e test instructions. SECURITY.md: describe the auth model (scrypt, hashed session tokens, HttpOnly cookie, per-advisor scoping, rate limits) and that password reset and MFA are not implemented yet.
- [ ] **Step 3:** Commit `ci: run e2e tests and document accounts`.
