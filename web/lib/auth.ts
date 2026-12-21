import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { gql, isUnauthenticated } from './graphql';
import { getSessionCookie } from './session';
import { ME, type Advisor } from './queries';
import { EXPIRED_PARAM } from './session-cookie';

/** Where to send a visitor whose cookie the API rejected; the proxy deletes the cookie on the way. */
export const EXPIRED_SIGN_IN = `/sign-in?${EXPIRED_PARAM}=1`;

export type AdvisorLookup =
  | { status: 'signed-in'; advisor: Advisor }
  | { status: 'signed-out' } // no cookie
  | { status: 'rejected' } // cookie present, but the API no longer accepts it (expired, revoked, forged)
  | { status: 'error'; message: string }; // API down or another failure

/** The signed-in advisor for this request. Deduplicated per request, so layout and page share one call. */
export const lookupAdvisor = cache(async (): Promise<AdvisorLookup> => {
  if (!(await getSessionCookie())) return { status: 'signed-out' };
  try {
    const { me } = await gql<{ me: Advisor }>(ME);
    return { status: 'signed-in', advisor: me };
  } catch (err) {
    if (isUnauthenticated(err)) return { status: 'rejected' };
    return { status: 'error', message: (err as Error).message };
  }
});

/**
 * For pages that need a session. A rejected (expired or revoked) cookie redirects to
 * /sign-in?expired=1, where the proxy deletes it. Returns the advisor, or undefined when the API
 * is unreachable (the page then shows its own error state).
 */
export async function requireAdvisor(): Promise<Advisor | undefined> {
  const result = await lookupAdvisor();
  if (result.status === 'signed-out') redirect('/sign-in');
  if (result.status === 'rejected') redirect(EXPIRED_SIGN_IN);
  return result.status === 'signed-in' ? result.advisor : undefined;
}
