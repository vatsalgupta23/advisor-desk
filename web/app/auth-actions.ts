'use server';

import { redirect } from 'next/navigation';
import { gql, GraphQLRequestError } from '@/lib/graphql';
import { clearSessionCookie, setSessionCookie } from '@/lib/session';
import { DEMO_SIGN_IN, SIGN_IN, SIGN_OUT, SIGN_UP, type AuthPayload } from '@/lib/queries';
import type { FormState } from './actions';

/** Like FormState, plus the non-secret fields so the form can keep them after a failed attempt. */
export interface AuthFormState extends FormState {
  name?: string;
  email?: string;
}

/**
 * Sign-in, sign-up, demo sign-in and sign-out. The API checks credentials and issues the session
 * token; these actions only move it into (or out of) the HttpOnly cookie. Lengths are checked here
 * too so oversized input never leaves this server. Passwords are never echoed back or logged.
 */

const TOO_MANY = 'Too many attempts. Try again in a few minutes.';
const GENERIC = 'Something went wrong. Please try again.';

const field = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

function authError(err: unknown, context: 'sign-in' | 'sign-up' | 'demo'): string {
  if (!(err instanceof GraphQLRequestError)) return GENERIC;
  switch (err.code) {
    case 'TOO_MANY_REQUESTS':
      // Sign-in: the API says whether this account is locked (15 minutes) or the IP is rate limited.
      return context === 'sign-in' && err.message ? err.message : TOO_MANY;
    case 'CONFLICT':
      return context === 'sign-up' ? 'An account with this email already exists.' : GENERIC;
    case 'UNAUTHENTICATED':
      return context === 'sign-in' ? err.message : GENERIC;
    case 'BAD_USER_INPUT':
      return context === 'sign-up'
        ? 'Check your details: name 2–200 characters, a valid email, password 12–128 characters.'
        : 'Enter a valid email and password.';
    case 'NOT_FOUND':
      return context === 'demo' ? 'The demo is not available right now.' : GENERIC;
    case 'API_UNREACHABLE':
      return 'The service is unavailable right now. Please try again shortly.';
    default:
      return GENERIC;
  }
}

async function startSession(payload: AuthPayload): Promise<void> {
  await setSessionCookie(payload.token, new Date(payload.expiresAt));
}

export async function signIn(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = field(form, 'email').trim();
  const password = field(form, 'password');
  if (email.length > 254) return { error: 'Enter a valid email address (at most 254 characters).' };
  if (!email || !password || password.length > 128) {
    return { error: 'Email or password is incorrect.', email };
  }
  try {
    const data = await gql<{ signIn: AuthPayload }>(SIGN_IN, { input: { email, password } }, { auth: false });
    await startSession(data.signIn);
  } catch (err) {
    return { error: authError(err, 'sign-in'), email };
  }
  redirect('/'); // outside try/catch: redirect works by throwing
}

export async function signUp(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const name = field(form, 'name').trim();
  const email = field(form, 'email').trim();
  const password = field(form, 'password');
  const keep = { name: name.slice(0, 200), email: email.slice(0, 254) };
  if (name.length < 2 || name.length > 200) return { error: 'Enter your name (2–200 characters).', ...keep };
  if (!email || email.length > 254 || !email.includes('@')) return { error: 'Enter a valid email address.', ...keep };
  if (password.length < 12 || password.length > 128) return { error: 'Use a password of 12–128 characters.', ...keep };
  try {
    const data = await gql<{ signUp: AuthPayload }>(SIGN_UP, { input: { name, email, password } }, { auth: false });
    await startSession(data.signUp);
  } catch (err) {
    return { error: authError(err, 'sign-up'), ...keep };
  }
  redirect('/');
}

export async function demoSignIn(): Promise<FormState> {
  try {
    const data = await gql<{ demoSignIn: AuthPayload }>(DEMO_SIGN_IN, undefined, { auth: false });
    await startSession(data.demoSignIn);
  } catch (err) {
    return { error: authError(err, 'demo') };
  }
  redirect('/');
}

/** Ends the session at the API (best effort), always drops the cookie, then goes to /sign-in. */
export async function signOut(): Promise<void> {
  try {
    await gql(SIGN_OUT);
  } catch {
    // Already expired, revoked or API down: the cookie is cleared either way.
  }
  await clearSessionCookie();
  redirect('/sign-in');
}
