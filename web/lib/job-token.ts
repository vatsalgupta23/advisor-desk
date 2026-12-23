import { createHmac } from 'node:crypto';

/** The bearer token the API expects on its daily job endpoint. Must match api/src/jobs/job-token.ts. */
export function dailyJobToken(sessionSecret: string): string {
  return createHmac('sha256', sessionSecret).update('advisor-desk:daily-job:v1').digest('base64url');
}
