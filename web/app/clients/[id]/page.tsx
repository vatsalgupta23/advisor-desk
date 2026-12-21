import { notFound, redirect } from 'next/navigation';
import { gql, GraphQLRequestError, isUnauthenticated } from '@/lib/graphql';
import { EXPIRED_SIGN_IN, requireAdvisor } from '@/lib/auth';
import { CLIENT_DETAIL, type ClientDetail } from '@/lib/queries';
import { money, signedMoney, signedPct, tone } from '@/lib/format';
import { AllocationStrip } from '@/components/AllocationStrip';
import { AddHoldingForm } from '@/components/AddHoldingForm';
import { ImportHoldings } from '@/components/ImportHoldings';
import { ClientNotes } from '@/components/ClientNotes';
import { ClientTasks } from '@/components/ClientTasks';
import { FounderPanel } from '@/components/FounderPanel';
import { WhatIfPanel } from '@/components/WhatIfPanel';
import { FounderForm } from '@/components/FounderForm';
import { HoldingsTable } from '@/components/HoldingsTable';
import { TargetAllocation } from '@/components/TargetAllocation';
import { ValueChart } from '@/components/ValueChart';
import { parseRange } from '@/lib/value-chart';

// In Next.js 15+, route params arrive as a Promise.
export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  const { id } = await params;
  const range = parseRange((await searchParams).range);
  await requireAdvisor();

  let client: ClientDetail;
  try {
    ({ client } = await gql<{ client: ClientDetail }>(CLIENT_DETAIL, { id, days: range.days }));
  } catch (err) {
    if (isUnauthenticated(err)) redirect(EXPIRED_SIGN_IN);
    if (err instanceof GraphQLRequestError && (err.code === 'NOT_FOUND' || err.code === 'BAD_USER_INPUT')) notFound();
    throw err;
  }

  const p = client.portfolio;
  // UTC calendar date, the same notion of "today" the API uses for the founder figures.
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <header className="page-head">
        <p className="client-meta">
          <span>{client.type === 'FOUNDER' ? 'Founder' : 'Individual investor'}</span>
          <span>{client.email}</span>
        </p>
        <h1>{client.name}</h1>

        <div className="headline">
          <p className="headline-value">{money(p.totalMarketValue)}</p>
          <p className={`headline-change ${tone(p.unrealizedGain)}`}>
            {signedMoney(p.unrealizedGain)} ({signedPct(p.unrealizedGainPct)}) since purchase
          </p>
        </div>
        <AllocationStrip positions={p.positions} />
        {p.hasUnreliablePrices && (
          <p className="notice">Some prices are demo or last-known values, not live quotes. Add an FMP API key for live prices.</p>
        )}
      </header>

      <ValueChart clientId={client.id} points={client.valueHistory} range={range.key} />

      <section aria-labelledby="holdings-heading">
        <h2 id="holdings-heading" tabIndex={-1}>Holdings</h2>
        {p.positions.length === 0 ? (
          <p className="muted">No holdings yet. Add the client&apos;s first position below.</p>
        ) : (
          <HoldingsTable clientId={client.id} positions={p.positions} totals={{ costBasis: p.totalCostBasis, marketValue: p.totalMarketValue, gain: p.unrealizedGain, gainPct: p.unrealizedGainPct }} />
        )}
        <AddHoldingForm clientId={client.id} />
        <ImportHoldings clientId={client.id} headingId="holdings-heading" />
      </section>

      <TargetAllocation
        key={client.targetAllocation.map((t) => `${t.ticker}:${t.targetPct}`).join('|')}
        clientId={client.id}
        saved={client.targetAllocation}
        positions={p.positions}
        plan={client.rebalance}
      />

      {client.founderProfile && (
        <>
          <FounderPanel profile={client.founderProfile} />
          {(() => {
            const f = client.founderProfile;
            // Re-seed the sliders whenever the saved founder details (or today's date) change.
            const key = `${f.fairValuePerShare}|${f.monthlyBurn}|${f.vestingStartDate}|${f.vestingMonths}|${f.cliffMonths}|${f.totalShares}|${f.companyCash}|${today}`;
            return <WhatIfPanel key={key} profile={f} liquidValue={p.totalMarketValue} today={today} />;
          })()}
        </>
      )}

      <section aria-labelledby="founder-form-heading">
        <details className="disclosure">
          <summary id="founder-form-heading">
            {client.founderProfile ? 'Edit founder details' : 'Add founder details'}
          </summary>
          <FounderForm clientId={client.id} profile={client.founderProfile} />
        </details>
      </section>

      <ClientTasks clientId={client.id} tasks={client.tasks} today={today} />

      <ClientNotes clientId={client.id} notes={client.notes} />
    </>
  );
}
