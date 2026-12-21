import { notFound, redirect } from 'next/navigation';
import { gql, GraphQLRequestError, isUnauthenticated } from '@/lib/graphql';
import { EXPIRED_SIGN_IN, requireAdvisor } from '@/lib/auth';
import { CLIENT_DETAIL, type ClientDetail } from '@/lib/queries';
import { count, money, price, signedMoney, signedPct, tone } from '@/lib/format';
import { AllocationStrip } from '@/components/AllocationStrip';
import { AddHoldingForm } from '@/components/AddHoldingForm';
import { FounderPanel } from '@/components/FounderPanel';
import { FounderForm } from '@/components/FounderForm';
import { removeHolding } from '@/app/actions';

const SOURCE_NOTE = { LIVE: '', CACHED: '', STALE: 'Last known price', DEMO: 'Demo price' } as const;

// In Next.js 15+, route params arrive as a Promise.
export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdvisor();

  let client: ClientDetail;
  try {
    ({ client } = await gql<{ client: ClientDetail }>(CLIENT_DETAIL, { id }));
  } catch (err) {
    if (isUnauthenticated(err)) redirect(EXPIRED_SIGN_IN);
    if (err instanceof GraphQLRequestError && (err.code === 'NOT_FOUND' || err.code === 'BAD_USER_INPUT')) notFound();
    throw err;
  }

  const p = client.portfolio;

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

      <section aria-labelledby="holdings-heading">
        <h2 id="holdings-heading">Holdings</h2>
        {p.positions.length === 0 ? (
          <p className="muted">No holdings yet. Add the client&apos;s first position below.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Ticker</th>
                  <th scope="col" className="num">Shares</th>
                  <th scope="col" className="num">Paid</th>
                  <th scope="col" className="num">Price</th>
                  <th scope="col" className="num">Value</th>
                  <th scope="col" className="num">Gain</th>
                  <th scope="col" className="num">Weight</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {p.positions.map((pos) => (
                  <tr key={pos.holdingId}>
                    <th scope="row">{pos.ticker}</th>
                    <td className="num">{count(pos.shares)}</td>
                    <td className="num">{price(pos.costBasisPerShare)}</td>
                    <td className="num">
                      {price(pos.price)}
                      {SOURCE_NOTE[pos.priceSource] && <span className="source">{SOURCE_NOTE[pos.priceSource]}</span>}
                    </td>
                    <td className="num">{money(pos.marketValue)}</td>
                    <td className={`num ${tone(pos.unrealizedGain)}`}>{signedPct(pos.unrealizedGainPct)}</td>
                    <td className="num">{pos.weightPct.toFixed(1)}%</td>
                    <td>
                      <form action={removeHolding}>
                        <input type="hidden" name="holdingId" value={pos.holdingId} />
                        <button type="submit" className="link-button" aria-label={`Remove ${pos.ticker}`}>Remove</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td />
                  <td className="num">{money(p.totalCostBasis)}</td>
                  <td />
                  <td className="num">{money(p.totalMarketValue)}</td>
                  <td className={`num ${tone(p.unrealizedGain)}`}>{signedPct(p.unrealizedGainPct)}</td>
                  <td className="num">100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <AddHoldingForm clientId={client.id} />
      </section>

      {client.founderProfile && <FounderPanel profile={client.founderProfile} />}

      <section aria-labelledby="founder-form-heading">
        <details className="disclosure">
          <summary id="founder-form-heading">
            {client.founderProfile ? 'Edit founder details' : 'Add founder details'}
          </summary>
          <FounderForm clientId={client.id} profile={client.founderProfile} />
        </details>
      </section>
    </>
  );
}
