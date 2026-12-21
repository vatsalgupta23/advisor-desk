/**
 * Cookie name and lifetime, shared by `lib/session.ts` (Server Components and Actions) and `proxy.ts`.
 * No `server-only` import here because the proxy bundle imports it too; it holds no secrets.
 *
 * `__Host-` makes the browser refuse the cookie unless it is Secure, has Path=/ and no Domain,
 * so a sibling subdomain can't plant or overwrite it. Plain HTTP dev servers can't use it.
 */
export const SESSION_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-advisor_session' : 'advisor_session';

export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/** Query flag on /sign-in that tells the proxy to drop a cookie the API no longer accepts. */
export const EXPIRED_PARAM = 'expired';
