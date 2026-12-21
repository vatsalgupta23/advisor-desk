# Interactive UI Implementation Plan

**Goal:** Make the dashboard feel like a working tool: a sortable, searchable client table, holdings you can edit in place and remove with undo, a founder "what-if" panel that updates live, and toasts plus pending states for every action.

**Architecture:** Pages stay Server Components that load data through `gql()`; each interactive piece is a small Client Component that receives that data as props and calls Server Actions for writes. The browser still never calls the API. Pure logic (sorting/filtering, form parsing, the founder calculation, the proxy redirect decision, client-IP parsing) lives in plain modules under `web/lib/` with Vitest unit tests; the founder calculation is a byte-identical copy of `api/src/founders/founder.calc.ts`, guarded by a test that fails if the two drift.

**Tech Stack:** Next.js 16 App Router, React 19 (`useActionState`, `useOptimistic`, `useTransition`), Vitest 3 for web unit tests, NestJS 11 + TypeORM 1.1 for the one new mutation, Jest e2e against Postgres.

**Spec:** `docs/specs/2026-12-17-production-ready-design.md` (section "PR 3").

## Global Constraints
- Branch `feature/interactive-ui`; one PR, squash-merged after CI is green. No attribution lines in commits or PR text.
- No client-side calls to the API: every read is a Server Component `gql()` call; every write is a Server Action. No new runtime dependencies in `web/` (Vitest and its types are dev-only).
- Every Server Action checks its input before calling the API, with the API's own limits: ticker `^[A-Za-z.]{1,10}$`, shares and cost per share `> 0` and `<= 1e12`, ids are UUIDs. The API stays the authority (it validates again and scopes by advisor).
- Keyboard and screen reader: sortable headers are `<button>`s inside `<th aria-sort=…>`; search and filter have visible labels; the result count is announced (`aria-live="polite"`); toasts live in one `role="status"` / `aria-live="polite"` region (errors use `role="alert"`); sliders are `<input type="range">` with a label and a visible value; Escape cancels an inline edit and returns focus to its Edit button.
- Toasts auto-dismiss after 6 s (paused while hovered or focused); the undo toast stays 8 s. At most 3 toasts visible, newest last.
- What-if panel copy: "What-if only. Nothing is saved." and no wording that reads as advice. Slider ranges: fair value per share 0 → 3 × current (step = current / 100, min step 0.01), monthly burn 0 → 3 × current (or 0 → 100 000 if current is 0; step 1 000), as-of date from vesting start to fully vested + 12 months, in whole months.
- Copy is plain and specific (no exclamation marks, no "Oops").
- CSP stays as is (nonce scripts); no inline `<script>`.

## Review Focus
1. Undo after the advisor navigates away or the toast expires → the removal stands, no error; undo after the same ticker was re-added in the meantime → the restored shares merge at a weighted-average cost (API's existing add behaviour), and the toast copy doesn't promise otherwise (Task 4 test on the undo helper + manual check).
2. Search with no matches → "No clients match …" with a "Clear filters" button, not an empty table; sorting puts clients with no largest stock / no founder data last in both directions (Task 3 tests).
3. What-if at extremes: burn 0 → "Not burning cash"; fair value 0 → vested value 0 and concentration 0 (no NaN/Infinity); as-of before the cliff → 0 vested; client with no holdings → concentration 100 % when vested value > 0 (Task 5 tests).
4. Inline edit with invalid input (0, negative, > 1e12, empty) → inline error, nothing sent; edit of a holding another advisor owns → NOT_FOUND from the API (Task 1 e2e + Task 4 tests).
5. A failed action (API down, rate limited) → an error toast with the action's message and the UI rolls back any optimistic change (Task 2 + Task 4).

---

### Task 1: `updateHolding` mutation (API)

**Files:**
- Create: `api/src/holdings/dto/update-holding.input.ts`, `api/test/holdings.e2e-spec.ts`
- Modify: `api/src/holdings/holdings.service.ts`, `api/src/clients/clients.resolver.ts`, `api/schema.gql` (regenerated)

**Interfaces:**
- Produces (GraphQL): `updateHolding(input: UpdateHoldingInput { id: ID!, shares: Float!, costBasisPerShare: Float! }): Holding` — same validators and limits as `AddHoldingInput` (`@IsUUID` id, `@IsPositive @Max(1e12)` numbers), `@Throttle` 60/min like the other mutations.
- `HoldingsService.update(advisorId: string, input: UpdateHoldingInput): Promise<Holding>`: one transaction; load the holding joined to its client filtered by `advisorId` with `pessimistic_write` on the holding; missing → `NotFoundException('Holding <id> not found')`; set shares and cost; save.

- [ ] **Step 1: Failing e2e tests** (`holdings.e2e-spec.ts`, `DEMO_MODE: 'false'`): owner updates shares 10 → 25 and cost 100 → 120 and re-reads them; advisor B updating A's holding → `NOT_FOUND` and A's values unchanged; shares 0, −1, 1e13 → `BAD_USER_INPUT`; non-UUID id → `BAD_USER_INPUT`; unauthenticated → `UNAUTHENTICATED`.
- [ ] **Step 2:** Run against a throwaway Postgres on port 5434 → FAIL.
- [ ] **Step 3:** Implement. **Step 4:** `npm test`, `npm run test:e2e`, lint, typecheck, build → green. Commit `feat(api): update a holding's shares and cost`.

### Task 2: Web test runner, toasts and pending states

**Files:**
- Create: `web/vitest.config.ts`, `web/lib/proxy-decision.ts`, `web/lib/proxy-decision.test.ts`, `web/lib/client-ip.test.ts`, `web/components/toast/ToastProvider.tsx`, `web/components/toast/toast-queue.ts`, `web/components/toast/toast-queue.test.ts`, `web/components/SubmitButton.tsx`
- Modify: `web/package.json` (scripts `test`: `vitest run`; dev deps `vitest`), `web/proxy.ts` (calls `proxyDecision`), `web/app/layout.tsx` (wraps the app in `ToastProvider`), `web/app/globals.css`, `.github/workflows/ci.yml` (web job runs `npm test` after typecheck), `web/tsconfig.json` if needed for test types

**Interfaces:**
- `proxyDecision(input: { pathname: string; search: string; hasSession: boolean }): { kind: 'next' } | { kind: 'redirect'; to: string } | { kind: 'clear-and-next' }` — the existing proxy redirect rules as a pure function; `proxy.ts` behaviour unchanged.
- Toast queue (pure): `type Toast = { id: string; kind: 'success' | 'error' | 'info'; message: string; action?: { label: string; run: () => void | Promise<void> }; durationMs: number }`; `pushToast(queue: Toast[], t: Toast): Toast[]` (keeps the newest 3), `dismissToast(queue: Toast[], id: string): Toast[]`.
- `useToast(): { show(t: Omit<Toast, 'id' | 'durationMs'> & { durationMs?: number }): string; dismiss(id: string): void }` from `ToastProvider.tsx` (a Client Component).
- `<SubmitButton pendingLabel="Saving…">Save</SubmitButton>` using `useFormStatus`, `aria-disabled` + `disabled` while pending.

- [ ] **Step 1: Failing tests:** `proxy-decision.test.ts` covers the full matrix (signed-out → `/sign-in` for `/` and `/clients/x`; `/sign-in`, `/sign-up` allowed signed-out; signed-in on `/sign-in` → `/`; `/sign-in?expired=1` with a cookie → `clear-and-next`; `/sign-in-foo` and `/SIGN-IN` are gated). `client-ip.test.ts` covers the cases from the PR 2 re-review (trust off → none; rightmost entry; x-real-ip fallback only when XFF absent; garbage, `ip:port`, bracketed IPv6, empty entries → none; `::ffff:1.2.3.4` accepted). `toast-queue.test.ts`: cap at 3 dropping the oldest, dismiss by id, unknown id is a no-op.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Implement; existing forms (`AddHoldingForm`, `NewClientForm`, `FounderForm`) show a success or error toast after their action resolves (keep their inline error text too). **Step 4:** `npm test`, lint, typecheck, build → green. Commit `feat(web): toasts, pending buttons and a unit-test runner`.

### Task 3: Sortable, searchable client table

**Files:**
- Create: `web/lib/client-table.ts`, `web/lib/client-table.test.ts`, `web/components/ClientTable.tsx`
- Modify: `web/app/page.tsx` (renders `<ClientTable clients={clients} />` instead of the inline table), `web/app/globals.css`

**Interfaces:**
- `type SortKey = 'name' | 'type' | 'value' | 'gain' | 'largest'`; `type TableState = { query: string; type: 'ALL' | 'INDIVIDUAL' | 'FOUNDER'; sort: SortKey; dir: 'asc' | 'desc' }`.
- `filterAndSort(clients: ClientListItem[], state: TableState): ClientListItem[]` — query matches name case-insensitively after trimming (also matches across accents via `localeCompare`-style normalisation `NFKD` + strip marks); name sort uses `Intl.Collator('en', { sensitivity: 'base', numeric: true })`; `largest` sorts by `largestStock.weightPct` with nulls last in both directions; ties fall back to name ascending (stable).
- `nextSort(state: TableState, key: SortKey): TableState` — clicking the active column flips direction; a new column starts `desc` for numbers and `asc` for name/type.
- Table state syncs to the URL query (`?q=&type=&sort=&dir=`) with `router.replace` (no history spam) so a sorted view can be shared or reloaded; invalid params fall back to defaults (`sort=name`, `dir=asc`, `type=ALL`).

- [ ] **Step 1: Failing tests** for `filterAndSort` (each key both directions; null `largestStock` last both ways; ties by name; query trims and ignores case and accents; type filter; empty input) and `nextSort`, and a `parseTableState(searchParams)` test for invalid values.
- [ ] **Step 2:** FAIL. **Step 3:** Implement the component: a labelled search input (`type="search"`), a labelled type select, header buttons with `aria-sort`, a polite live line "Showing N of M clients", and an empty state "No clients match “…”." with a "Clear filters" button. **Step 4:** green. Commit `feat(web): sort, search and filter the client table`.

### Task 4: Edit holdings in place and remove with undo

**Files:**
- Create: `web/lib/holding-form.ts`, `web/lib/holding-form.test.ts`, `web/components/HoldingsTable.tsx`
- Modify: `web/app/actions.ts`, `web/lib/queries.ts`, `web/app/clients/[id]/page.tsx`, `web/app/globals.css`

**Interfaces:**
- Consumes: Task 1 `updateHolding`; Task 2 `useToast`, `SubmitButton`.
- `parseHoldingEdit(form: FormData): { ok: true; value: { id: string; shares: number; costBasisPerShare: number } } | { ok: false; error: string }` with the Global Constraints limits.
- Server Actions: `updateHolding(prev: FormState, form: FormData): Promise<FormState>`; `removeHolding(holdingId: string): Promise<{ ok: true; removed: { clientId: string; ticker: string; shares: number; costBasisPerShare: number } } | { ok: false; error: string }>` (reads the holding's values from the client query it already has — the component passes them, the action re-validates); `restoreHolding(input: { clientId; ticker; shares; costBasisPerShare }): Promise<FormState>` which calls the existing `addHolding` mutation.
- `HoldingsTable` (Client Component) gets `clientId` and `positions`; uses `useOptimistic` to hide a removed row immediately and to show edited values while saving; on failure the row comes back and an error toast shows.

- [ ] **Step 1: Failing tests** for `parseHoldingEdit` (valid; empty; 0; negative; 1e13; non-numeric; non-UUID id) and for a pure `undoToastCopy(ticker, shares)` → `Removed 10 shares of AAPL.` with action label `Undo`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement: each row has Edit and Remove buttons; Edit swaps shares and cost cells for labelled number inputs with Save/Cancel (Enter saves, Escape cancels and refocuses Edit); Remove hides the row and shows the undo toast (8 s); Undo calls `restoreHolding` and shows "Restored AAPL." or the error. **Step 4:** `npm test`, lint, typecheck, build → green; manual check against a local stack (throwaway DB on 5434): edit, cancel with Escape, invalid value, remove + undo, remove + let it expire, remove + navigate away. Commit `feat(web): edit holdings in place and undo a removal`.

### Task 5: Founder what-if panel

**Files:**
- Create: `web/lib/founder-calc.ts` (byte-identical copy of `api/src/founders/founder.calc.ts`), `web/lib/founder-calc.test.ts`, `web/lib/what-if.ts`, `web/lib/what-if.test.ts`, `web/components/WhatIfPanel.tsx`
- Modify: `web/app/clients/[id]/page.tsx` (renders `<WhatIfPanel profile={…} liquidValue={portfolio.totalMarketValue} />` under `FounderPanel` when there is a founder profile), `web/app/globals.css`, `README.md` (one line: the calc is shared and a test guards drift)

**Interfaces:**
- `whatIf(profile: FounderProfile, liquidValue: number, overrides: { fairValuePerShare: number; monthlyBurn: number; asOf: string /* YYYY-MM-DD */ }): FounderResult` — calls `calculateFounder` from the copy.
- `sliderRanges(profile: FounderProfile): { fairValue: { min; max; step }; burn: { min; max; step }; months: { min: 0; max: number } }` per Global Constraints; the as-of slider value is a month offset from vesting start converted to a date with the same month arithmetic as the calc.

- [ ] **Step 1: Failing tests:** `founder-calc.test.ts` reads `../api/src/founders/founder.calc.ts` and asserts it equals `web/lib/founder-calc.ts` after normalising line endings (message tells you to copy the API file); `what-if.test.ts` covers Review Focus 3 (burn 0, fair value 0, before cliff, after full vest, no holdings), and that with no overrides the result equals the API's `metrics` for the seeded Priya profile (hard-coded fixture).
- [ ] **Step 2:** FAIL. **Step 3:** Implement the panel inside a `<details open>` disclosure titled "What if…": three labelled sliders each with the current value and a "today/current" tick, live outputs (vested value and %, still to vest, company runway, wealth in this company) each showing the change from today's figures (e.g. `+$40,000`), and a "Reset" button. Copy: "What-if only. Nothing is saved." **Step 4:** green. Commit `feat(web): founder what-if sliders`.

### Task 6: Docs

**Files:** Modify `README.md`, `SECURITY.md` (only if something security-relevant changed).

- [ ] **Step 1:** README: describe the new interactions briefly, add `npm test` to the web scripts and to "Running the checks", and the `updateHolding` mutation in the API section. Remove "no web test runner" from known limits if listed. Commit `docs: interactive UI and web tests`.
