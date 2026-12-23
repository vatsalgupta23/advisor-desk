type EnvVars = Record<string, string | undefined>;

/**
 * Where the GraphQL API lives. On Vercel, API_INTERNAL_URL is the API's private address, set by the
 * service binding in vercel.json (a base URL without /graphql). Everywhere else API_URL is the full endpoint.
 */
export function apiUrl(env: EnvVars): string {
  if (env.API_INTERNAL_URL) {
    if (!/^https?:\/\//.test(env.API_INTERNAL_URL) || !URL.canParse(env.API_INTERNAL_URL)) {
      throw new Error('API_INTERNAL_URL must be an absolute http(s) URL.');
    }
    const { origin, pathname } = new URL(env.API_INTERNAL_URL);
    return `${origin}${pathname.replace(/\/+$/, '')}/graphql`; // keeps a path prefix, if there is one
  }
  return env.API_URL || 'http://localhost:4000/graphql';
}

/** The API's daily job endpoint, next to its GraphQL endpoint. */
export function dailyJobUrl(env: EnvVars): string {
  return apiUrl(env).replace(/\/graphql\/?$/, '') + '/internal/daily-job';
}

/**
 * Set TRUST_PROXY_HEADERS=true only when this web app runs behind a proxy or load balancer you control
 * that writes the client IP to X-Forwarded-For. Otherwise a visitor could pick their own IP.
 * On Vercel it defaults to true: Vercel overwrites X-Forwarded-For, so visitors can't forge it.
 */
export function trustProxyHeaders(env: EnvVars): boolean {
  const value = env.TRUST_PROXY_HEADERS;
  return value ? value === 'true' : env.VERCEL === '1';
}
