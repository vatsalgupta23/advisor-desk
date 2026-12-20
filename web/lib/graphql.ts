import 'server-only';
import { headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { getSessionCookie } from './session';
import { clientIp } from './client-ip';

/**
 * Tiny GraphQL client. Runs only on the server (Server Components and Server Actions),
 * so the browser never talks to the API directly and no API details reach the client.
 * A full app might use Apollo Client or urql; plain fetch keeps every step visible.
 *
 * Every call forwards two things from the incoming browser request:
 * - the session cookie, as `Authorization: Bearer <cookie value>` (unless `auth: false`);
 * - the visitor's IP, as a single-entry `X-Forwarded-For`, so the API's per-IP rate limits
 *   count visitors rather than this server. Only behind a trusted proxy; see `lib/client-ip.ts`.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:4000/graphql';

/**
 * Set TRUST_PROXY_HEADERS=true only when this web app runs behind a proxy or load balancer you control
 * that appends the client IP to X-Forwarded-For. Otherwise a visitor could pick their own IP.
 */
const TRUST_PROXY_HEADERS = process.env.TRUST_PROXY_HEADERS === 'true';

export class GraphQLRequestError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

export interface GqlOptions {
  /** Send the session cookie. Default true; public operations (sign-in, sign-up) pass false. */
  auth?: boolean;
}

let warnedSharedRateLimit = false;

/** Production without TRUST_PROXY_HEADERS: say once per process that rate limits aren't per visitor. */
function warnIfNoClientIp(): void {
  if (TRUST_PROXY_HEADERS || warnedSharedRateLimit || process.env.NODE_ENV !== 'production') return;
  warnedSharedRateLimit = true;
  console.warn(
    'TRUST_PROXY_HEADERS is not set: no visitor IP is sent to the API, so its rate limits are shared ' +
      'across all visitors. Set TRUST_PROXY_HEADERS=true when this app runs behind a proxy you control.',
  );
}

/** Reads the cookie and client IP of the current request. Outside a request scope: nothing (fail closed). */
async function requestContext(withAuth: boolean): Promise<{ token?: string; ip?: string }> {
  try {
    const [token, h] = await Promise.all([withAuth ? getSessionCookie() : undefined, headers()]);
    return { token, ip: clientIp(h, TRUST_PROXY_HEADERS) };
  } catch (err) {
    unstable_rethrow(err); // let Next.js's own control-flow errors through
    return {};
  }
}

export async function gql<T>(query: string, variables?: Record<string, unknown>, options: GqlOptions = {}): Promise<T> {
  warnIfNoClientIp();
  const { token, ip } = await requestContext(options.auth !== false);
  const reqHeaders: Record<string, string> = { 'content-type': 'application/json' };
  if (token) reqHeaders.authorization = `Bearer ${token}`;
  if (ip) reqHeaders['x-forwarded-for'] = ip;

  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify({ query, variables }),
      cache: 'no-store', // portfolio data must always be fresh
    });
  } catch {
    // The API's address is internal: only spell it out in development.
    const message =
      process.env.NODE_ENV === 'production'
        ? "Can't reach the server right now."
        : `Can't reach the API at ${API_URL}. Is it running?`;
    throw new GraphQLRequestError(message, 'API_UNREACHABLE');
  }

  let body: { data?: T; errors?: { message: string; extensions?: { code?: string } }[] };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new GraphQLRequestError('The API sent a response this app could not read.', 'BAD_RESPONSE');
  }
  if (body.errors?.length) {
    const first = body.errors[0];
    throw new GraphQLRequestError(first.message, first.extensions?.code);
  }
  return body.data as T;
}

export const isUnauthenticated = (err: unknown): boolean =>
  err instanceof GraphQLRequestError && err.code === 'UNAUTHENTICATED';
