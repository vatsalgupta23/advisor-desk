/**
 * The session-gate rules of `proxy.ts` as a pure function, so they can be unit tested.
 * Decides on cookie presence only (the API decides whether the cookie is valid).
 *
 * Result shape:
 * - `{ kind: 'redirect', to }`: send the visitor to `to` (a path, resolved against the request URL).
 * - `{ kind: 'next', stripSessionCookie, clearSessionCookie }`: continue to the page.
 * - `{ kind: 'clear-and-next', stripSessionCookie: true, clearSessionCookie: true }`: a stale cookie on
 *   `/sign-in?expired=1`. The cookie is removed from the request the app sees (so the layout renders
 *   signed out) and deleted in the response (so it can't loop the visitor between / and /sign-in).
 * `stripSessionCookie` / `clearSessionCookie` are false for plain `next` today; they exist so the
 * caller never has to re-derive the rules.
 */

import { EXPIRED_PARAM } from '@/lib/session-cookie';

/** Pages a signed-out visitor may open. Everything else needs the session cookie. */
const AUTH_PAGES = new Set(['/sign-in', '/sign-up']);

export type ProxyDecision =
  | { kind: 'redirect'; to: string }
  | { kind: 'next'; stripSessionCookie: boolean; clearSessionCookie: boolean }
  | { kind: 'clear-and-next'; stripSessionCookie: true; clearSessionCookie: true };

export function proxyDecision(input: { pathname: string; search: string; hasSession: boolean }): ProxyDecision {
  const { pathname, search, hasSession } = input;
  const onAuthPage = AUTH_PAGES.has(pathname);
  const expired = pathname === '/sign-in' && new URLSearchParams(search).has(EXPIRED_PARAM);

  if (!onAuthPage && !hasSession) return { kind: 'redirect', to: '/sign-in' };
  if (onAuthPage && hasSession && !expired) return { kind: 'redirect', to: '/' };
  if (onAuthPage && hasSession) {
    return { kind: 'clear-and-next', stripSessionCookie: true, clearSessionCookie: true };
  }
  return { kind: 'next', stripSessionCookie: false, clearSessionCookie: false };
}
