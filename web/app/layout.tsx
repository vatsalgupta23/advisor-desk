import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';
import { publicSans } from './fonts';
import { gql } from '@/lib/graphql';
import { CLIENT_LIST, type ClientListItem } from '@/lib/queries';
import { money } from '@/lib/format';
import { RailLink } from '@/components/RailLink';
import { SignOutButton } from '@/components/SignOutButton';
import { lookupAdvisor } from '@/lib/auth';
import { ToastProvider } from '@/components/toast/ToastProvider';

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
  const session = await lookupAdvisor();

  // Signed out (sign-in and sign-up pages, or a rejected cookie): no client rail.
  if (session.status === 'signed-out' || session.status === 'rejected') {
    return (
      <html lang="en" className={publicSans.variable}>
        <body>
          <ToastProvider>
            <main className="auth-shell">{children}</main>
          </ToastProvider>
        </body>
      </html>
    );
  }

  const { clients, error } = await loadClients();

  return (
    <html lang="en" className={publicSans.variable}>
      <body>
        <ToastProvider>
        <div className="desk">
          <nav className="rail" aria-label="Clients">
            <Link href="/" className="brand">Advisor Desk</Link>
            <div className="rail-account">
              {session.status === 'signed-in' ? (
                <span className="rail-advisor">
                  <span className="visually-hidden">Signed in as </span>
                  {session.advisor.name}
                </span>
              ) : (
                <span className="rail-error">{session.message}</span>
              )}
              <SignOutButton />
            </div>

            <RailLink href="/">
              <span className="rail-name">Overview</span>
            </RailLink>

            <h2 className="rail-heading">Clients</h2>
            {error && session.status === 'signed-in' && <p className="rail-error">{error}</p>}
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
        </ToastProvider>
      </body>
    </html>
  );
}
