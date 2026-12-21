# Planning Tools Implementation Plan

**Goal:** Give advisors the tools they plan with: a portfolio value-over-time chart, a target allocation with the trades that would restore it, client notes and follow-up tasks that surface in "Needs attention" when overdue, and CSV import of holdings with a preview. Finish with a plain-language pass over the README and all UI copy.

**Architecture:** Each feature is an API slice (entity + migration + service + resolver fields/mutations, scoped by advisor like everything else) followed by a web slice (Server Components read through `gql()`, Client Components write through Server Actions). Pure logic (rebalancing, CSV parsing, chart scaling, attention rules) lives in plain modules with unit tests. The browser still never calls the API.

**Tech Stack:** NestJS 11, TypeORM 1.1 migrations, Postgres 16, Jest unit + e2e; Next.js 16 App Router, React 19, Vitest. No new runtime dependencies on either side: the chart is hand-written SVG, the CSV parser is a small RFC 4180 reader, the daily snapshot runs from an in-process timer plus a CLI script.

**Spec:** `docs/specs/2026-12-17-production-ready-design.md` (section "PR 4").

## Global Constraints
- Branch `feature/planning-tools`; one PR, squash-merged after CI is green. No attribution lines in commits or PR text.
- Every new query field and mutation is scoped by advisor: a client the caller doesn't own → `NOT_FOUND`, exactly like existing operations. Writes go through `this.dataSource.transaction` with `lockOwnedClient` where they depend on client state.
- Every mutation has `@Throttle` 60/min, except `importHoldings` and `previewHoldingsImport` at 10/min.
- Input limits (DTO validators in the API, repeated as checks in Server Actions): note body 1–2 000 chars (trimmed); task title 1–200 chars (trimmed); due date `YYYY-MM-DD`, a real calendar date between 2000-01-01 and 2100-12-31; target allocation at most 50 rows, tickers `^[A-Za-z.]{1,10}$` and unique (case-insensitive), each `targetPct` > 0 and ≤ 100 with at most 2 decimals, sum exactly 100 within 0.01; CSV text at most 100 000 characters and 500 data rows.
- Dates are calendar dates in UTC (snapshots, "today", overdue). Say so in the UI where it matters ("Due dates use UTC").
- Copy never reads as advice. Rebalancing is described as arithmetic: "The trades that would bring this portfolio back to the target you set. This ignores taxes, fees and which lots to sell." No "should", "recommend", "we suggest".
- Plain, specific copy; no exclamation marks.
- Each API task adds one migration generated with `npm run migration:generate` against a throwaway Postgres (port 5434); `npm run migration:show` shows no pending drift afterwards.
- CSP unchanged; no inline scripts; no new external origins.

## Review Focus
1. Snapshot job run twice the same day, or by two instances at once → one row per client per day, latest value wins, no error (Task 1 e2e: call `snapshotAll` twice; unique index + `ON CONFLICT DO UPDATE`).
2. Value chart with 0 or 1 points, all-equal values, or a gap of missing days → an empty-state sentence, a flat line with a sensible axis, and a line that doesn't pretend missing days had data (Task 2 tests on the scale and path helpers).
3. Target allocation that doesn't sum to 100, duplicate tickers in different case, or a ticker the client doesn't hold → validation error naming the problem; unheld ticker becomes a "buy"; held ticker missing from the target becomes "sell all" (Task 3 tests + e2e).
4. A task due today is not overdue; due yesterday is; completed tasks never appear in "Needs attention" (Task 5 e2e, Task 6 attention tests).
5. CSV with a BOM, CRLF line endings, quoted fields with commas, blank trailing lines, header in another case or column order, a duplicate ticker, and a row with bad numbers → preview shows each row's own error; nothing is written while any row has an error; a valid file imports all rows in one transaction (Task 7 tests + e2e).

---

### Task 1: Daily portfolio snapshots (API)

**Files:**
- Create: `api/src/snapshots/portfolio-snapshot.entity.ts`, `snapshots.module.ts`, `snapshots.service.ts`, `snapshot.scheduler.ts`, `snapshot-cli.ts`, `snapshots.models.ts`, `api/src/migrations/<ts>-PortfolioSnapshots.ts`, `api/test/snapshots.e2e-spec.ts`
- Modify: `api/src/clients/clients.resolver.ts` (new field), `api/src/app.module.ts`, `api/src/demo/demo-data.ts` (history), `api/package.json` (`"snapshot": "node dist/snapshots/snapshot-cli.js"`, `"snapshot:dev": "ts-node src/snapshots/snapshot-cli.ts"`), `api/schema.gql`, `api/test/setup.ts` (`SNAPSHOT_SCHEDULER: 'false'` by default)

**Interfaces:**
- Entity `portfolio_snapshot`: `id uuid`, `clientId uuid` (FK → client, `ON DELETE CASCADE`), `date date`, `marketValue numeric(18,2)`, `costBasis numeric(18,2)`, `createdAt`; unique index `(clientId, date)`.
- `SnapshotsService.snapshotAll(date: string /* YYYY-MM-DD */): Promise<number>` — for every client of every advisor, compute the portfolio with `PortfolioService.summarize` and upsert `(clientId, date)` with `INSERT … ON CONFLICT ("clientId", "date") DO UPDATE`; returns rows written. Processes clients in batches of 100.
- `SnapshotScheduler`: on module init and then every hour (`setInterval`, `unref()`ed, cleared on shutdown) calls `snapshotAll(todayUtc())` unless `SNAPSHOT_SCHEDULER=false`. Errors are logged, never thrown.
- GraphQL: `ValuePoint { date: String!, marketValue: Float!, costBasis: Float! }`; `Client.valueHistory(days: Int = 180): [ValuePoint!]!` with `days` validated 1–730, oldest first, scoped through the parent client (already owner-checked).
- Demo seed: for each demo client, 365 days of deterministic history (seeded pseudo-random walk, ±1.2 % daily, ending at today's computed value; cost basis constant), so the chart has shape.

- [ ] **Step 1: Failing e2e tests:** two advisors; A's client with holdings; `snapshotAll` twice for the same date → one row, second value wins; `valueHistory(days: 30)` returns A's points oldest first; B querying A's client → `NOT_FOUND`; `days: 0` and `days: 731` → `BAD_USER_INPUT`; deleting the client deletes its snapshots. Unit test for the demo history generator (365 points, last equals target value, deterministic).
- [ ] **Step 2:** FAIL. **Step 3:** Implement + migration. **Step 4:** unit, e2e, lint, typecheck, build green; `migration:show` clean. Commit `feat(api): daily portfolio snapshots and value history`.

### Task 2: Value-over-time chart (web)

**Files:**
- Create: `web/lib/value-chart.ts`, `web/lib/value-chart.test.ts`, `web/components/ValueChart.tsx`
- Modify: `web/lib/queries.ts` (`valueHistory(days: $days) { date marketValue costBasis }` on `CLIENT_DETAIL`, with `$days` from the page), `web/app/clients/[id]/page.tsx`, `web/app/globals.css`

**Interfaces:**
- `chartGeometry(points: ValuePoint[], size: { width: number; height: number; padding: number }): { valuePath: string; costPath: string; yTicks: { y: number; label: string }[]; xTicks: { x: number; label: string }[]; empty: boolean }` — pure; splits the path (`M` instead of `L`) where consecutive dates are more than 1 day apart; y-axis from a "nice" rounded min/max with ≥ 1 % headroom; all-equal values get a ±5 % band.
- `ValueChart` is a Server Component rendering inline SVG (`role="img"`, `aria-label` summarising first/last value and change) plus a visually hidden table of the points for screen readers; range links `1M · 3M · 6M · 1Y` set `?range=` on the client page (`30/90/180/365` days, default 180, invalid → 180).

- [ ] **Step 1:** Invoke the `dataviz` skill before writing chart code and follow it (palette, marks, axis rules, accessibility). **Step 2: Failing tests** for `chartGeometry` (0 points → empty; 1 point → empty with the sentence "History starts after the first daily snapshot."; flat series; gap splits the path; ticks are rounded money labels) and for `parseRange`. **Step 3:** FAIL. **Step 4:** Implement; show the chart at the top of the client page under the header figures, with "Cost basis" as a dashed second line and a one-line legend. **Step 5:** green. Commit `feat(web): portfolio value chart`.

### Task 3: Target allocation and rebalancing trades (API)

**Files:**
- Create: `api/src/targets/target-allocation.entity.ts`, `targets.module.ts`, `targets.service.ts`, `targets.resolver.ts`, `rebalance.calc.ts`, `rebalance.calc.spec.ts`, `dto/set-target-allocation.input.ts`, `targets.models.ts`, migration `<ts>-TargetAllocations.ts`, `api/test/targets.e2e-spec.ts`
- Modify: `api/src/app.module.ts`, `api/schema.gql`

**Interfaces:**
- Entity `target_allocation`: `id`, `clientId` (FK cascade), `ticker`, `targetPct numeric(5,2)`; unique `(clientId, ticker)`.
- Mutation `setTargetAllocation(input: { clientId: ID!, targets: [{ ticker: String!, targetPct: Float! }!]! }): [TargetAllocation!]!` — replaces the whole set in one transaction after `lockOwnedClient`; empty list clears the target. Validation per Global Constraints (custom class-validator for sum and uniqueness).
- `Client.targetAllocation: [TargetAllocation!]!` and `Client.rebalance: RebalancePlan` (null when no target).
- `rebalance(positions: { ticker; shares; price; marketValue }[], targets: { ticker; targetPct }[], prices: Map<string, number>): RebalancePlan` — pure. `RebalancePlan { totalValue, maxDriftPct, rows: [{ ticker, currentPct, targetPct, driftPct, tradeValue, tradeShares, action: BUY | SELL | HOLD }] }`; whole shares only, rounded toward zero; `HOLD` when |drift| < 0.5 points or the trade is under one share; sells of held tickers not in the target are full sells; rows sorted by |tradeValue| desc.
- Price for a target ticker the client doesn't hold comes from `PriceService.getQuote`.

- [ ] **Step 1: Failing tests:** calc (balanced → all HOLD; unheld target → BUY; untargeted holding → SELL all; whole-share rounding; empty portfolio → BUY plan sized 0 with a `totalValue` of 0 → all HOLD); e2e (set, read, replace, clear; sum 99.98 → error; `AAPL` + `aapl` → error; 51 rows → error; other advisor → NOT_FOUND).
- [ ] **Step 2:** FAIL. **Step 3:** Implement + migration. **Step 4:** green. Commit `feat(api): target allocation and rebalancing trades`.

### Task 4: Target allocation editor and trades table (web)

**Files:**
- Create: `web/lib/target-form.ts`, `web/lib/target-form.test.ts`, `web/components/TargetAllocation.tsx`
- Modify: `web/lib/queries.ts`, `web/app/actions.ts` (`saveTargetAllocation`), `web/app/clients/[id]/page.tsx`, `web/lib/attention.ts` (+ test), `web/app/page.tsx` query (adds `rebalance { maxDriftPct }` to `CLIENT_LIST`), `web/app/globals.css`

**Interfaces:**
- `parseTargetRows(rows: { ticker: string; targetPct: string }[]): { ok: true; value } | { ok: false; errors: Record<number, string>; total: number }` — same limits as the API.
- Editor: rows of ticker + percent inputs, "Add row", "Remove", "Fill from current holdings" (pre-fills current weights rounded to 2 decimals with the remainder on the largest), a live total ("Total 98.50 % — must be 100 %"), Save via `SubmitButton`, toasts.
- Trades table under the editor: ticker, current %, target %, drift, action ("Buy 12 shares · $3,410"), and the copy from Global Constraints.
- Attention: `maxDriftPct ≥ 5` → WARNING "Portfolio is N points away from its target allocation."

- [ ] **Step 1: Failing tests** for `parseTargetRows`, the fill-from-holdings helper, and the new attention rule. **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** green. Commit `feat(web): target allocation editor and rebalancing trades`.

### Task 5: Client notes and follow-up tasks (API)

**Files:**
- Create: `api/src/notes/client-note.entity.ts`, `client-task.entity.ts`, `notes.module.ts`, `notes.service.ts`, `notes.resolver.ts`, `dto/*.input.ts`, migration `<ts>-NotesAndTasks.ts`, `api/test/notes.e2e-spec.ts`
- Modify: `api/src/app.module.ts`, `api/src/graphql-context.ts` (+ loader), `api/src/demo/demo-data.ts` (a few notes and tasks, one overdue), `api/schema.gql`

**Interfaces:**
- `client_note`: `id`, `clientId` (cascade), `body text`, `createdAt`. `client_task`: `id`, `clientId` (cascade), `title`, `dueDate date`, `doneAt timestamptz null`, `createdAt`; index `(clientId, doneAt, dueDate)`.
- Mutations: `addNote(clientId, body): ClientNote`, `deleteNote(id): Boolean`, `addTask(input: { clientId, title, dueDate }): ClientTask`, `setTaskDone(id, done: Boolean!): ClientTask`, `deleteTask(id): Boolean` — all owner-scoped through the client (`NOT_FOUND` otherwise).
- Fields: `Client.notes(limit: Int = 50): [ClientNote!]!` (newest first, limit 1–200), `Client.tasks: [ClientTask!]!` (open first by due date, then done by doneAt desc, max 200), `Client.overdueTasks: [ClientTask!]!` (open and `dueDate < today UTC`), batched with a per-request DataLoader so the client list makes one query.

- [ ] **Step 1: Failing e2e:** add/list/delete notes; body "   " → BAD_USER_INPUT; 2 001 chars → error; tasks due yesterday/today/tomorrow → only yesterday overdue; marking done removes it from overdue; `2026-02-30` → error; other advisor on every mutation → NOT_FOUND; client list with overdue tasks across 3 clients issues one tasks query (assert via a counting logger or the loader). **Step 2:** FAIL. **Step 3:** Implement + migration. **Step 4:** green. Commit `feat(api): client notes and follow-up tasks`.

### Task 6: Notes and tasks UI (web)

**Files:**
- Create: `web/lib/task-form.ts`, `web/lib/task-form.test.ts`, `web/components/ClientNotes.tsx`, `web/components/ClientTasks.tsx`
- Modify: `web/lib/queries.ts`, `web/app/actions.ts` (`addNote`, `deleteNote`, `addTask`, `setTaskDone`, `deleteTask`), `web/app/clients/[id]/page.tsx`, `web/lib/attention.ts` (+ test), `CLIENT_LIST` (`overdueTasks { id title dueDate }`), `web/app/globals.css`

**Interfaces:**
- Tasks: add form (title, due date input with min/max), list with a checkbox per task (optimistic toggle, rollback + error toast on failure), overdue tasks marked "Overdue" with the date, Delete with confirmation via an Undo toast like holdings (re-add on undo). "Due dates use UTC."
- Notes: textarea with a live character count (`1,234 / 2,000`), newest first, each with its date and a Delete button (Undo toast re-adds).
- Attention: each overdue task → WARNING "Follow-up overdue since <long date>: <title>", sorted with other warnings.

- [ ] **Step 1: Failing tests** for `parseTaskInput`, `parseNoteInput`, and the overdue attention rule (due today excluded, done excluded). **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** green. Commit `feat(web): client notes and follow-up tasks`.

### Task 7: CSV holdings import (API)

**Files:**
- Create: `api/src/imports/csv.ts`, `csv.spec.ts`, `holdings-import.ts`, `holdings-import.spec.ts`, `imports.module.ts`, `imports.resolver.ts`, `imports.models.ts`, `api/test/imports.e2e-spec.ts`
- Modify: `api/src/holdings/holdings.service.ts` (`addMany(manager, clientId, rows)` reusing the merge rule), `api/src/app.module.ts`, `api/schema.gql`

**Interfaces:**
- `parseCsv(text: string): string[][]` — RFC 4180: quoted fields, doubled quotes, commas/newlines inside quotes, CRLF/LF, strips a UTF-8 BOM, ignores blank lines. Throws `CsvError` with a line number for an unterminated quote.
- `validateHoldingsCsv(text: string): { rows: ImportRow[]; validCount: number; errorCount: number }` — header required, case-insensitive, any order, extra columns ignored; required columns `ticker`, `shares`, `cost_per_share` (also accepts `cost basis per share` and `costBasisPerShare`). Each `ImportRow { line, ticker, shares, costBasisPerShare, error: String | null }` with the API's limits; a ticker repeated in the file is allowed and noted as "Combined with line N at an average cost."
- `previewHoldingsImport(clientId: ID!, csv: String!): ImportPreview!` — validates only (owner-checked). `importHoldings(clientId: ID!, csv: String!): ImportResult! { imported: Int! }` — re-validates; any error → `BAD_USER_INPUT` listing up to 10 line errors, nothing written; otherwise one transaction with `lockOwnedClient` and `addMany`. Both throttled 10/min; csv `@MaxLength(100_000)`.

- [ ] **Step 1: Failing tests:** parser cases from Review Focus 5; validator (missing column → file-level error; 501 rows → error; bad numbers per row); e2e (preview with mixed rows returns per-row errors and writes nothing; import of a valid file merges into existing tickers at weighted cost in one transaction; import with one bad row → BAD_USER_INPUT and no rows written; other advisor → NOT_FOUND). **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** green. Commit `feat(api): CSV import of holdings with preview`.

### Task 8: CSV import UI (web)

**Files:**
- Create: `web/components/ImportHoldings.tsx`, `web/lib/import-file.ts`, `web/lib/import-file.test.ts`
- Modify: `web/lib/queries.ts`, `web/app/actions.ts` (`previewImport`, `runImport`), `web/app/clients/[id]/page.tsx`, `web/app/globals.css`

**Interfaces:**
- `readCsvFile(file: { size: number; type: string; name: string }): { ok: true } | { ok: false; error: string }` — accepts `.csv` / `text/csv` / `text/plain` up to 100 KB.
- A disclosure "Import holdings from a CSV file" under the add form: file input (label, accepted types, a downloadable example `ticker,shares,cost_per_share` shown as text, not a download), "Preview" (Server Action with the file's text) → table of rows with OK / error per row and a summary "12 rows ready · 2 with errors"; "Import 12 holdings" enabled only when there are no errors; success toast "Imported 12 holdings." and the page refreshes.

- [ ] **Step 1: Failing tests** for `readCsvFile` and the preview summary helper. **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** green. Commit `feat(web): import holdings from CSV`.

### Task 9: Plain-language pass and docs

**Files:** Modify `README.md`, `SECURITY.md` (snapshot job and import limits), every user-facing string in `web/app/**` and `web/components/**` (and API error messages that reach the UI).

- [ ] **Step 1:** Invoke the `unslop` skill and apply it to README.md and all UI copy: page text, labels, buttons, empty states, toasts, errors, alert messages (web and the API messages that reach the UI). Keep meaning, limits and legal-ish caveats intact; keep the "not advice" wording.
- [ ] **Step 2:** README: document the snapshot scheduler (`SNAPSHOT_SCHEDULER`, `npm run snapshot` for an external cron), the new features, the CSV format with an example, and the new tables. SECURITY.md: note the import size/row limits and throttles.
- [ ] **Step 3:** Run all checks (API unit, e2e, lint, typecheck, build; web test, lint, typecheck, build) — copy changes must not break tests that assert strings; update those tests in the same commit. Commit `docs: plain-language pass over README and UI copy`.
