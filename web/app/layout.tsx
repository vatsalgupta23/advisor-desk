import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';
import { gql } from '@/lib/graphql';
import { CLIENT_LIST, type ClientListItem } from '@/lib/queries';
import { money } from '@/lib/format';
import { RailLink } from '@/components/RailLink';

export const metadata: Metadata = {
  title: 'Advisor Desk',
  description: 'Portfolio and founder planning tools for financial advisors',
};

// Always render on request: this is live client data, never a static page.
export const dynamic = 'force-dynamic';

async function loadClients(): Promise<{ clients: ClientListItem[]; error?: string }> {
  try {
    return await gql<{ clients: ClientListItem[] }>(CLIENT_LIST);
  } catch (err) {
    return { clients: [], error: (err as Error).message };
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { clients, error } = await loadClients();

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>
        <div className="desk">
          <nav className="rail" aria-label="Clients">
            <Link href="/" className="brand">Advisor Desk</Link>

            <RailLink href="/">
              <span className="rail-name">Overview</span>
            </RailLink>

            <h2 className="rail-heading">Clients</h2>
            {error && <p className="rail-error">{error}</p>}
            <ul className="rail-list">
              {clients.map((c) => (
                <li key={c.id}>
                  <RailLink href={`/clients/${c.id}`}>
                    <span className="rail-name">
                      {c.name}
                      {c.type === 'FOUNDER' && <span className="tag">Founder</span>}
                    </span>
                    <span className="rail-value">{money(c.portfolio.totalMarketValue)}</span>
                  </RailLink>
                </li>
              ))}
            </ul>
            <Link href="/clients/new" className="button button-quiet rail-add">Add client</Link>
          </nav>

          <main className="pane">{children}</main>
        </div>
      </body>
    </html>
  );
}
