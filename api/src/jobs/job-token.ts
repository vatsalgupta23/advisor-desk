import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Bearer token for the daily job endpoint. Derived from SESSION_SECRET with its own label, so there is no
 * second secret to manage and the token is useless for anything else. web/lib/job-token.ts makes the same one.
 */
export function dailyJobToken(sessionSecret: string): string {
  return createHmac('sha256', sessionSecret).update('advisor-desk:daily-job:v1').digest('base64url');
}

export function isDailyJobRequest(authorization: string | undefined, sessionSecret: string): boolean {
  const given = Buffer.from(authorization ?? '');
  const expected = Buffer.from(`Bearer ${dailyJobToken(sessionSecret)}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
