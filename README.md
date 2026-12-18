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
| Tests | Jest (portfolio math, vesting math, price provider) |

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
npm run seed                # adds 4 demo clients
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

Open http://localhost:3000.

**4. Optional: live prices**

Get a free key at [financialmodelingprep.com](https://site.financialmodelingprep.com/developer/docs), put it in `api/.env` as `FMP_API_KEY=...`, and restart the API. Without a key, the app uses built-in demo prices and says so on screen.

**5. Run the tests**

```bash
cd api
npm test
```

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

To see DataLoader batching, set `DB_LOGGING=true` in `api/.env`, restart, and run the first query. It loads every client's holdings in **one** SQL query, not one per client.

## Project layout

```
api/src/
  main.ts                    Starts Nest, global validation, CORS
  app.module.ts              Database, GraphQL config, per-request DataLoaders
  clients/                   Client entity, queries/mutations, Client.portfolio field
  holdings/                  Holding entity, DataLoader, add/merge/remove
  portfolio/                 Pure portfolio math + its GraphQL output types
  pricing/                   FMP client: timeout, retry with backoff, cache, fallback
  founders/                  Founder profile, vesting/runway math, alerts
  common/                    Money column transformer, GraphQL error formatting
  seed.ts                    Demo data
  schema.gql                 Generated GraphQL schema (read-only, for reference)

web/
  app/layout.tsx             Client rail (server-rendered)
  app/page.tsx               Overview: book totals, needs-attention list, client table
  app/clients/[id]/page.tsx  Client page: headline value, allocation, holdings, founder view
  app/actions.ts             Server Actions that call GraphQL mutations
  lib/graphql.ts             Minimal server-only GraphQL client
  lib/queries.ts             Queries, mutations and their TypeScript types
  components/                Forms (client components) and display pieces
```

## Security

See [SECURITY.md](SECURITY.md) for how to report a vulnerability and for the current dependency notes.

## Known limits and next steps

- No login yet. A real version needs auth and per-advisor access rules so advisors only see their own clients.
- `Client.founderProfile` is loaded per client. It could use a DataLoader like holdings.
- Prices are fetched one ticker at a time because the free FMP plan has no batch endpoint.
- The fund list used to skip diversified ETFs in concentration checks is hard-coded. A data provider would supply it.
- Founder alerts are prompts for the advisor, not tax or legal advice.
