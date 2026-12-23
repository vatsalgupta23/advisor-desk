# Advisor Desk

[![CI](https://github.com/vatsalgupta23/advisor-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/vatsalgupta23/advisor-desk/actions/workflows/ci.yml)

A small internal tool for financial advisors. It shows each client's portfolio with live prices, flags clients who need attention, and adds a **founder view** for clients who run early-stage startups: equity vesting, the company's cash runway, and how much of their wealth sits in one private company.

Built with the same stack as many modern fintech platforms:

| Layer | Tech |
| --- | --- |
| Frontend | Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript |
| API | NestJS 11, GraphQL (Apollo, code-first), class-validator, DataLoader |
| Database | PostgreSQL 16 with TypeORM |
| Market data | Financial Modeling Prep (FMP) API, with retries, caching and a demo fallback |
| Auth | Email and password accounts, HttpOnly session cookie, per-advisor data |
| Tests | Jest (portfolio math, vesting math, price provider) plus end-to-end tests against a real Postgres; Vitest for the web app's pure logic |

## How it fits together

```
Browser
  │  HTML (server-rendered) + form posts
  ▼
Next.js  web/            Server Components fetch data; Server Actions run mutations
  │  GraphQL over HTTP (server to server)
  ▼
NestJS   api/            Resolvers → Services → pure calc functions
  │            │
  │ TypeORM    │ fetch (retry, timeout, cache)
  ▼            ▼
PostgreSQL   FMP quote API
```

The browser never calls the API directly. Next.js talks to it from the server, so API details stay off the client.

## Run it locally

You need **Node.js 22+** and either **Docker** (easiest) or a local PostgreSQL 16.

**1. Start the database**

```bash
docker compose up -d
```

No Docker? Install PostgreSQL, then create a user `advisor` with password `advisor` and a database `advisor_desk`.

> If your local database was created by the old auto-sync (before migrations existed), reset it first with `docker compose down -v && docker compose up -d`. This deletes all local data. Then run the migrations below.

After changing an entity, generate a migration with `npm run migration:generate -- src/migrations/<Name>` (run from `api/`), review it, and commit it.

**2. Start the API** (terminal 1)

```bash
cd api
npm install
cp .env.example .env        # Windows: copy .env.example .env
npm run migration:run       # creates the tables
npm run seed                # adds the demo advisor and 4 sample clients
npm run dev
```

The API is at http://localhost:4000/graphql. Open it in a browser for GraphiQL, an in-browser query editor.

**3. Start the web app** (terminal 2)

```bash
cd web
npm install
cp .env.example .env.local  # Windows: copy .env.example .env.local
npm run dev
```

Open http://localhost:3000. You'll land on the sign-in page.

**Accounts and the demo.** Click **Create an account** to sign up with a name, email and a password of 12 to 128 characters. Each advisor sees only their own clients. `npm run seed` creates (or refreshes) only the demo advisor `demo@advisor-desk.app` and its 4 sample clients; it doesn't touch other accounts. The demo account has no password, and nobody can sign up with its email. After 10 sign-in attempts for one email within 15 minutes, that email is locked out of sign-in for the rest of the 15 minutes (a successful sign-in resets the count). To show the one-click **Try the demo** button, set `DEMO_MODE=true` in `api/.env` and restart the API. To put the demo back to its original data, run `npm run demo:reset` (from `api/`). It does the same as the seed. In production it refuses to run unless `DEMO_MODE=true`.

If your local database already had clients before accounts existed, the migration moves them to a placeholder account (`legacy@advisor-desk.local`) that can't sign in. If you want a clean start, reset the local database with `docker compose down -v && docker compose up -d`, then run the migrations again. That deletes all local data.

**4. Optional: live prices**

Get a free key at [financialmodelingprep.com](https://site.financialmodelingprep.com/developer/docs), put it in `api/.env` as `FMP_API_KEY=...`, and restart the API. Without a key, the app uses built-in demo prices and says so on screen.

**5. Run the tests**

```bash
cd api
npm test             # unit tests
npm run test:e2e     # end-to-end tests

cd ../web
npm test             # unit tests (Vitest)
```

The end-to-end tests need `DATABASE_URL` set to a throwaway Postgres database. They **truncate every table**, so don't point them at data you want to keep. Example against the docker-compose database, after running the migrations:

```bash
DATABASE_URL=postgres://advisor:advisor@localhost:5433/advisor_desk npm run test:e2e
```

(On Windows PowerShell: `$env:DATABASE_URL="postgres://advisor:advisor@localhost:5433/advisor_desk"; npm run test:e2e`.)

## What you can do in the app

- **Client table.** On the overview, sort by any column, search by name (case and accents are ignored) and filter by individual or founder. The current view is kept in the URL, so you can reload or share it.
- **Holdings.** Edit shares and price paid in place: Enter saves, Escape cancels. Remove shows an Undo for 8 seconds. Undo adds the holding back; if the same ticker was added again in the meantime, the two merge at an average cost.
- **Founder "What if" panel.** Sliders for fair value per share, monthly burn and the as-of date. Vested value, still to vest, runway and wealth in the company update as you move them, with the change from today. It runs in the browser using a copy of the API's founder calculation (`web/lib/founder-calc.ts`); a unit test fails if the copy drifts from `api/src/founders/founder.calc.ts`. Nothing is saved.
- **Value history.** Each client page charts the portfolio's market value over time, with cost basis as a dashed line. Points come from daily snapshots (see [Daily snapshots](#daily-snapshots)), so the chart starts after the first one. Days without a snapshot are left as gaps, not filled in.
- **Target allocation and rebalancing.** Set a target mix per client: up to 50 tickers, each above 0 and at most 100 percent with at most 2 decimals, adding up to exactly 100. **Fill from current holdings** copies the current mix. The page then lists the buy and sell trades (in shares and dollars) that would bring the portfolio back to the target. This is arithmetic only: it ignores taxes, fees and which lots to sell, and it isn't advice. A ticker in the target that the client doesn't hold becomes a buy; a held ticker missing from the target is sold in full. Share counts are estimates when prices are demo or last-known values.
- **Notes and follow-up tasks.** Add dated notes (1 to 2,000 characters) and tasks with a title (1 to 200 characters) and a due date. Due dates use UTC. A task is overdue the day after its due date, so one due today isn't overdue yet. Overdue open tasks appear in **Needs attention** on the overview; completed tasks don't.
- **CSV import of holdings.** Choose a `.csv` file on the client page to see a row-by-row preview before anything is saved. See [CSV import](#csv-import).
- **Feedback.** Saves and failures show a toast message, and buttons show a pending label while they work.

### Daily snapshots

The API stores one portfolio snapshot per client per UTC day (the `portfolio_snapshot` table). Two ways to take them:

- **In-process scheduler (default).** A job inside the API runs at startup and then once an hour, and fills in today's snapshot for every client. A repeat run on the same day updates that day's row; it doesn't add another. Turn it off with `SNAPSHOT_SCHEDULER=false` (the API checks the value at startup and refuses anything other than `true` or `false`).
- **External cron.** Set `SNAPSHOT_SCHEDULER=false` and run `npm run snapshot` from `api/` once a day. It needs a build first (`npm run build`), takes today's snapshot for every client, and exits non-zero on failure. `npm run snapshot:dev` does the same from the TypeScript source.

Read the history in GraphQL with `valueHistory(days: 180)` on a client. `days` runs from 1 to 730 and defaults to 180; points come back oldest first.

### CSV import

The preview and import accept a header row with these columns, in any order and in any letter case:

| Column | Accepted header names |
| --- | --- |
| Ticker | `ticker` |
| Shares | `shares` |
| Price paid per share | `cost_per_share`, `cost basis per share` or `costbasispershare` |

Example:

```csv
ticker,shares,cost_per_share
VTI,120,215.40
BND,300,72.15
BRK.B,15,310.00
```

- Limits: 100,000 characters, 500 holdings per import, and 100 KB for the file in the browser.
- A UTF-8 byte order mark, CRLF line endings, quoted fields with commas and blank trailing lines are fine.
- Every row is checked and shown in the preview with its own error. Nothing is written while any row has an error.
- A ticker repeated in the file, or one the client already holds, is merged into one holding at the weighted average cost.
- The import is all or nothing: a valid file adds every row in one database transaction.

## Try these in GraphiQL

All clients with their totals:

```graphql
{
  clients {
    name
    type
    portfolio { totalMarketValue unrealizedGainPct largestStock { ticker weightPct } }
  }
}
```

A founder's vesting, as of a future date:

```graphql
{
  clients {
    name
    founderProfile {
      companyName
      metrics(asOf: "2027-06-01") { vestedPct vestedValue runwayMonths alerts { level message } }
    }
  }
}
```

A validation error (watch the clean error message):

```graphql
mutation {
  addHolding(input: { clientId: "not-a-uuid", ticker: "TOO LONG TICKER", shares: -5, costBasisPerShare: 10 }) { id }
}
```

Change a holding's shares and price paid (only for your own clients; same limits as `addHolding`):

```graphql
mutation {
  updateHolding(input: { id: "<holding id>", shares: 12, costBasisPerShare: 95.5 }) { id ticker shares costBasisPerShare }
}
```

To see DataLoader batching, set `DB_LOGGING=true` in `api/.env`, restart, and run the first query. It loads every client's holdings in **one** SQL query, not one per client.

## Project layout

```
api/src/
  main.ts                    Starts Nest, global validation, CORS
  app.module.ts              Database, GraphQL config, per-request DataLoaders
  clients/                   Client entity, queries/mutations, Client.portfolio field
  holdings/                  Holding entity, DataLoader, add/merge/update/remove
  portfolio/                 Pure portfolio math + its GraphQL output types
  pricing/                   FMP client: timeout, retry with backoff, cache, fallback
  founders/                  Founder profile, vesting/runway math, alerts
  snapshots/                 Daily portfolio snapshots: service, hourly scheduler, `npm run snapshot` script
  targets/                   Target allocation per client and the rebalancing math
  notes/                     Client notes and follow-up tasks
  imports/                   CSV parsing, row checks and the holdings import
  common/                    Money column transformer, GraphQL error formatting
  auth/                      Sign-up, sign-in, sessions, auth guard
  demo/                      Demo advisor, seed data, reset script
  seed.ts                    Creates or refreshes the demo advisor
  schema.gql                 Generated GraphQL schema (read-only, for reference)

web/
  app/layout.tsx             Client rail (server-rendered)
  app/page.tsx               Overview: book totals, needs-attention list, client table
  app/clients/[id]/page.tsx  Client page: headline value, allocation, holdings, founder view
  app/actions.ts             Server Actions that call GraphQL mutations
  lib/graphql.ts             Minimal server-only GraphQL client
  lib/founder-calc.ts        Copy of the API's founder math for the what-if sliders; a test fails if the two drift
  lib/queries.ts             Queries, mutations and their TypeScript types
  lib/client-table.ts        Sort, search and filter logic for the client table (pure, tested)
  lib/holding-form.ts        Validation and Undo-toast copy for editing holdings (pure, tested)
  lib/what-if.ts             Slider ranges and what-if calculation on top of the founder math
  lib/proxy-decision.ts      Decides which routes need a signed-in session (pure, tested)
  lib/value-chart.ts         Scale and path helpers for the value chart (pure, tested)
  lib/target-form.ts         Target allocation checks and trade labels (pure, tested)
  lib/task-form.ts           Note and task checks (pure, tested)
  lib/import-file.ts         CSV file checks and import messages (pure, tested)
  lib/attention.ts           Rules for the Needs attention list (pure, tested)
  components/toast/          Toast provider, queue logic and the action-result hook
  components/                Forms (client components) and display pieces
```

### Database tables

Migrations create these tables beyond the original advisor, client, holding and founder ones:

| Table | Holds |
| --- | --- |
| `portfolio_snapshot` | One row per client per UTC day: market value and cost basis. |
| `target_allocation` | One row per client and ticker with the target percent. |
| `client_note` | Notes written on a client. |
| `client_task` | Follow-up tasks with a due date and a done timestamp. |

## Configuration

API (`api/.env`, see `api/.env.example`):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. Required in production. |
| `SESSION_SECRET` | Signs session cookies. Required in production, at least 32 characters. A fixed dev-only value is used outside production. |
| `DEMO_MODE` | `true` enables the one-click demo sign-in. Default `false`. |
| `SNAPSHOT_SCHEDULER` | `false` turns off the hourly in-process daily portfolio snapshot (dates are UTC). `npm run snapshot` in `api/` takes one snapshot and exits. Default `true`. |
| `RUN_MIGRATIONS_ON_START` | `false` stops the API applying pending migrations when it starts. Default `true` (`false` on Vercel). |
| `DB_POOL_MAX` | Most database connections per API instance. Default `10` (`5` on Vercel), minimum `2`. |
| `TRUST_PROXY` | `true` makes the API read the client IP from `X-Forwarded-For` for rate limiting. Default `false`. |
| `CORS_ORIGINS` | Comma-separated browser origins allowed to call the API. |
| `FMP_API_KEY` | Optional live prices. |

Web (`web/.env.local`, see `web/.env.example`):

| Variable | Purpose |
| --- | --- |
| `API_URL` | GraphQL endpoint of the API. Not needed on Vercel, where `API_INTERNAL_URL` is set for you. |
| `TRUST_PROXY_HEADERS` | `true` makes the web app forward the visitor IP to the API. Default `false`. |

### Running in production

- Serve the web app over **HTTPS**. Session cookies are `Secure` in production, so a plain-HTTP deploy on a non-localhost host can't sign in.
- Recommended setup: put the web app behind a proxy or platform you control and set `TRUST_PROXY_HEADERS=true`. The web app then reads the visitor IP (the rightmost `X-Forwarded-For` entry, or `X-Real-IP` when that header is absent) and passes it to the API. Keep the API on a private network, reachable only from the web app, and set `TRUST_PROXY=true` there.
- **The API must not be publicly reachable when `TRUST_PROXY=true`.** Anyone who can call it directly could forge `X-Forwarded-For` and dodge the rate limits.
- Without `TRUST_PROXY_HEADERS`, every visitor shares one rate-limit bucket for sign-in, sign-up and demo sign-in, and production logs a warning. Signed-in requests are limited per advisor either way.
- Rate limits per IP and per advisor are kept in memory by each API instance, so running several instances multiplies them. The per-account sign-in limit is stored in Postgres and shared.
- Run `npm run migration:run`, `npm run seed` and `npm run demo:reset` (from `api/`) with the same environment as the API: `NODE_ENV=production`, `DATABASE_URL`, `SESSION_SECRET` and the rest. They validate the configuration the same way and refuse to start without it.
- Demo: run `npm run seed` first (in production it needs `ALLOW_SEED_IN_PRODUCTION=true`), then turn on `DEMO_MODE=true`. Schedule `npm run demo:reset` (for example hourly) with your platform's cron.

### Deploying to Vercel

[vercel.json](vercel.json) deploys both apps as one Vercel project, using [Services](https://vercel.com/docs/services) and [Schedules](https://vercel.com/docs/schedules). Both are in beta.

- The web app gets the public URL. The API has no public route; the web app reaches it at a private address.
- Only `main` deploys. Other branches don't, so a pull request can't touch the production database.
- The production build applies pending migrations, and creates the demo account the first time `DEMO_MODE` is on. The old version keeps serving until the new one is ready, so a migration has to work with both.
- Once a day, after the US market closes, a private scheduled function resets the demo account and records portfolio snapshots.

One-time setup:

1. In Vercel, import this repository. Keep the root directory as the repository root. The first deployment fails on purpose until steps 2 and 3 are done.
2. Under **Storage**, add **Neon** Postgres in the Washington, D.C. (`iad1` / `us-east-1`) region and connect it to the project's **Production** environment. It sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
3. Add these Production environment variables, then deploy again:

   | Variable | Value |
   | --- | --- |
   | `SESSION_SECRET` | A random string: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
   | `TRUST_PROXY` | `true`, so rate limits count visitors. Safe here because the API is private. |
   | `DEMO_MODE` | `true` for the one-click demo. |
   | `FMP_API_KEY` | Optional, for live prices. |

4. Under **Settings → Build and Deployment → Deployment Checks**, require the GitHub checks **API**, **Web** and **Secret scan**. A new version then gets the public URL only after they pass on `main`.

## Security

See [SECURITY.md](SECURITY.md) for how to report a vulnerability and for the current dependency notes.

## Known limits and next steps

- Password reset, multi-factor sign-in and email verification aren't built yet. See [SECURITY.md](SECURITY.md).
- `Client.founderProfile` is loaded per client. It could use a DataLoader like holdings.
- Prices are fetched one ticker at a time because the free FMP plan has no batch endpoint.
- The fund list used to skip diversified ETFs in concentration checks is hard-coded. A data provider would supply it.
- Founder alerts are prompts for the advisor, not tax or legal advice.
