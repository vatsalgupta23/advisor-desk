import 'server-only';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from './session-cookie';

/**
 * The session cookie holds the API's opaque token (`<token>.<hmac>`). The browser never reads it
 * (HttpOnly); the Next.js server forwards it to the API as `Authorization: Bearer <value>`.
 */

const isProd = process.env.NODE_ENV === 'production';

export async function getSessionCookie(): Promise<string | undefined> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  return value || undefined;
}

/** Only callable from a Server Action or Route Handler (Server Components can't set cookies). */
export async function setSessionCookie(value: string, expiresAt: Date): Promise<void> {
  const secondsLeft = Math.floor((expiresAt.getTime() - Date.now()) / 1000);
  const maxAge = Number.isFinite(secondsLeft) ? Math.min(Math.max(secondsLeft, 0), SESSION_MAX_AGE_SECONDS) : SESSION_MAX_AGE_SECONDS;
  (await cookies()).set(SESSION_COOKIE, value, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isProd,
    maxAge,
  });
}

/** Only callable from a Server Action or Route Handler. */
export async function clearSessionCookie(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isProd,
    maxAge: 0,
  });
}
