/**
 * Which visitor IP to pass to the API (as a single-entry X-Forwarded-For) for per-visitor rate limits.
 * Pure function so it can be tested without a request; `lib/graphql.ts` calls it with the incoming headers.
 *
 * Client-supplied headers are trusted only when TRUST_PROXY_HEADERS=true, i.e. this web app runs behind
 * a proxy or load balancer you control. Then the RIGHTMOST X-Forwarded-For entry is used (the one the
 * nearest trusted proxy appended; anything to its left could have been sent by the visitor), falling
 * back to X-Real-IP only when X-Forwarded-For is absent. With the flag off no IP is sent at all.
 */

const IP_CHARS = /^[0-9A-Fa-f:.]{2,45}$/;

export function validIp(value: string | null | undefined): string | undefined {
  const ip = value?.trim();
  return ip && IP_CHARS.test(ip) && (ip.includes('.') || ip.includes(':')) ? ip : undefined;
}

export function clientIp(h: Pick<Headers, 'get'>, trustProxyHeaders: boolean): string | undefined {
  if (!trustProxyHeaders) return undefined;
  const xff = h.get('x-forwarded-for');
  if (xff !== null) return validIp(xff.split(',').pop());
  return validIp(h.get('x-real-ip'));
}
