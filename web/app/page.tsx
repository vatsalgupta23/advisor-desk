import Link from 'next/link';
import { redirect } from 'next/navigation';
import { gql, isUnauthenticated } from '@/lib/graphql';
import { EXPIRED_SIGN_IN, requireAdvisor } from '@/lib/auth';
import { CLIENT_LIST, type ClientListItem } from '@/lib/queries';
import { attentionItems } from '@/lib/attention';
import { money, signedPct, tone } from '@/lib/format';
import { AlertBadge } from '@/components/AlertBadge';

export default async function OverviewPage() {
  await requireAdvisor();
  let clients: ClientListItem[];
  try {
    ({ clients } = await gql<{ clients: ClientListItem[] }>(CLIENT_LIST));
  } catch (err) {
    if (isUnauthenticated(err)) redirect(EXPIRED_SIGN_IN);
    return (
      <div className="empty">
        <h1>The API isn&apos;t responding</h1>
        <p>{(err as Error).message}</p>
        {process.env.NODE_ENV !== 'production' && (
          <p>Start it with <code>npm run dev</code> in the <code>api</code> folder, then reload this page.</p>
        )}
      </div>
    );
  }

  const managed = clients.reduce((sum, c) => sum + c.portfolio.totalMarketValue, 0);
  const founderEquity = clients.reduce((sum, c) => sum + (c.founderProfile?.metrics.vestedValue ?? 0), 0);
  const attention = attentionItems(clients);

  return (
    <>
      <header className="page-head">
        <h1>Your book</h1>
        <dl className="figures">
          <div>
            <dt>Invested assets</dt>
            <dd>{money(managed)}</dd>
          </div>
          <div>
            <dt>Clients</dt>
            <dd>{clients.length}</dd>
          </div>
          <div>
            <dt>Vested founder equity, at last valuation</dt>
            <dd>{money(founderEquity)}</dd>
          </div>
        </dl>
      </header>

      <section aria-labelledby="attention-heading">
        <h2 id="attention-heading">Needs attention</h2>
        {attention.length === 0 ? (
          <p className="muted">Nothing flagged. Every client is within your rules.</p>
        ) : (
          <ul className="attention">
            {attention.map((a, i) => (
              <li key={i}>
                <AlertBadge level={a.level} />
                <Link href={`/clients/${a.clientId}`} className="attention-client">{a.clientName}</Link>
                <span>{a.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="clients-heading">
        <h2 id="clients-heading">All clients</h2>
        {clients.length === 0 ? (
          <p className="muted">No clients yet. <Link href="/clients/new">Add your first client</Link>.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Client</th>
                  <th scope="col">Type</th>
                  <th scope="col" className="num">Portfolio value</th>
                  <th scope="col" className="num">Gain since purchase</th>
                  <th scope="col" className="num">Largest single stock</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/clients/${c.id}`}>{c.name}</Link></td>
                    <td>{c.type === 'FOUNDER' ? 'Founder' : 'Individual'}</td>
                    <td className="num">{money(c.portfolio.totalMarketValue)}</td>
                    <td className={`num ${tone(c.portfolio.unrealizedGainPct)}`}>{signedPct(c.portfolio.unrealizedGainPct)}</td>
                    <td className="num">
                      {c.portfolio.largestStock ? `${c.portfolio.largestStock.ticker} ${c.portfolio.largestStock.weightPct.toFixed(0)}%` : 'None'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
