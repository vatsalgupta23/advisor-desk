# Advisor Desk: production-ready version

## Why
Advisor Desk is a portfolio piece showing a modern fintech stack (Next.js + NestJS GraphQL + Postgres).
Today it is a single-user demo: no login, no CI, tables built by `synchronize`, and every screen is a
plain server form. The goal is a version that holds up to a reviewer's scrutiny as a real product:
safe to deploy, multi-advisor, and pleasant to click through.

## Goals
- Ship-quality engineering: CI/CD, lint, type-check, tests, migrations, security headers, rate limits.
- Advisor accounts: each advisor sees and changes only their own clients.
- A one-click demo sign-in with seeded data, so a visitor can try it without signing up.
- A more interactive UI and a few features an advisor would actually use.
- Plain, human copy in the README and UI (unslop pass).

## Non-goals
- Real money movement, trading, or custodian integrations.
- Password reset by email, SSO, or multi-factor auth (noted as next steps).
- Mobile app.

## Anti-goals
- A demo login that works as a backdoor in production (demo must be its own sandboxed account,
  with no extra privileges, and can be switched off by env var).
- Client-side calls to the API that expose it directly to the browser (keep the server-to-server design).
- Anything that reads as tax or investment advice.

## Approaches considered
1. **Four PRs in sequence (picked).** Foundation → accounts → interactivity → features + unslop.
   Each PR is reviewable and CI-gated; later PRs build on the security and auth model.
2. One big branch. Faster to write, but unreviewable and against the one-branch-per-feature rule.
3. A hosted auth provider (Clerk/Auth0). Less code, but adds an external dependency and hides the
   auth work this portfolio piece is meant to show. Rejected in favour of first-party sessions.

## Design

### PR 1: `feature/production-foundation`
- ESLint (flat config) for `api` and `web`; `typecheck` and `lint` scripts in both.
- TypeORM migrations replace `synchronize: true`; a `migration:run` script; initial migration from
  the current entities.
- Env validation at API start: fail fast in production if `DATABASE_URL` or `SESSION_SECRET` is missing.
- API: helmet-style headers, GraphQL query depth/complexity limit, rate limiting on mutations,
  GraphiQL and CORS only in development, input length limits on every DTO.
- Web: security headers with a per-request CSP nonce (via `proxy.ts`), HSTS, frame-ancestors, nosniff,
  Referrer-Policy, Permissions-Policy. Self-host the font so the CSP stays tight.
- GitHub Actions: `ci.yml` (npm ci, lint, typecheck, tests with a Postgres service, build, `npm audit
  --audit-level=high`), `codeql.yml`, `dependency-review.yml` on PRs, gitleaks secret scan.
  Actions pinned to commit SHAs, least-privilege `permissions`. `dependabot.yml` for npm and actions.
- `SECURITY.md`.

### PR 2: `feature/advisor-accounts`
- `Advisor` entity (email, name, argon2/scrypt password hash). `Client.advisorId` foreign key.
- Sign up / sign in / sign out pages in Next.js. Session = random token stored hashed in a `session`
  table; cookie is HttpOnly, Secure, SameSite=Lax, signed. Next.js forwards the session token to the
  API on every GraphQL call; the API resolves the advisor and scopes every query and mutation by it.
- Every resolver checks ownership (a client, holding or founder profile from another advisor is
  "not found"). Rate limiting on sign-in and sign-up.
- Demo: a "Try the demo" button signs into a seeded demo advisor. Enabled by `DEMO_MODE=true`;
  demo data resets on a schedule (a script run by the deploy platform's cron).

### PR 3: `feature/interactive-ui`
- Client table: sort by any column, search by name, filter by type (client component over server data).
- Holdings: edit shares and cost in place; remove with an undo toast.
- Founder "what-if" panel: sliders for fair value per share, as-of date and monthly burn that update
  vested value, concentration and runway live (pure calc shared with the API, run in the browser).
- Toasts for saved/failed actions; pending states on buttons.

### PR 4: `feature/planning-tools`
- Value-over-time chart: daily snapshots of each portfolio's value (snapshot job + demo history).
- Target allocation per client and suggested trades to get back to target.
- Client notes and follow-up tasks with due dates, surfaced in "Needs attention" when overdue.
- CSV import of holdings with a preview and per-row validation errors.
- Unslop pass over README and all UI copy.

## Left to the builder
Library choices within these constraints (e.g. which rate limiter, which chart library), exact
component structure, test layout, and migration naming.
