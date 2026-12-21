import { NextResponse, type NextRequest } from 'next/server';
import { EXPIRED_PARAM, SESSION_COOKIE } from '@/lib/session-cookie';

/** Pages a signed-out visitor may open. Everything else needs the session cookie. */
const AUTH_PAGES = new Set(['/sign-in', '/sign-up']);

function contentSecurityPolicy(nonce: string): string {
  const isDev = process.env.NODE_ENV === 'development';
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data:`,
    `font-src 'self'`,
    `connect-src 'self'`,
    `frame-ancestors 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `object-src 'none'`,
  ].join('; ');
}

/**
 * Runs before every page request:
 * 1. Session gate, on cookie presence only (the API decides whether the cookie is valid):
 *    no cookie → /sign-in; cookie on /sign-in or /sign-up → /.
 * 2. Stale cookies. When the API rejects a cookie, pages redirect to /sign-in?expired=1. Here that
 *    URL is never bounced back to / and the cookie is deleted, so a stale cookie can't loop the
 *    visitor between / and /sign-in. On the auth pages the cookie is also stripped from the request
 *    the app sees, so the layout renders them signed out.
 * 3. A per-request nonce Content-Security-Policy.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const onAuthPage = AUTH_PAGES.has(pathname);
  const expired = pathname === '/sign-in' && searchParams.has(EXPIRED_PARAM);

  if (!onAuthPage && !hasSession) {
    return NextResponse.redirect(new URL('/sign-in', request.url));
  }
  if (onAuthPage && hasSession && !expired) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  if (onAuthPage && hasSession) {
    request.cookies.delete(SESSION_COOKIE);
    const rest = request.cookies.toString();
    if (rest) requestHeaders.set('cookie', rest);
    else requestHeaders.delete('cookie');
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  if (expired && hasSession) {
    response.cookies.set(SESSION_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 0,
    });
  }
  return response;
}

// Not gated: Next's build assets and the metadata files crawlers and browsers fetch without a
// session (favicon, robots.txt, sitemap.xml, and the generated icon / apple-icon routes).
// There is no public/ folder, so no other static files need excluding.
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico$|robots\\.txt$|sitemap\\.xml$|(?:apple-)?icon(?:\\.\\w+)?$).*)',
  ],
};
