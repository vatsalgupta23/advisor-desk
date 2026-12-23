import { handleSchedule } from '@vercel/schedules';
import { apiUrl } from '@/lib/api-config';
import { dailyJobToken } from '@/lib/job-token';

export const maxDuration = 300;

/**
 * Vercel's daily schedule runs this (see vercel.json). The schedule trigger makes it a private function with
 * no public URL. It lives in the web app because Vercel builds the whole Nest API as a single function.
 */
export const POST = handleSchedule(async () => {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is not set, so the daily job cannot call the API.');

  const res = await fetch(new URL('/internal/daily-job', apiUrl(process.env)), {
    method: 'POST',
    headers: { authorization: `Bearer ${dailyJobToken(secret)}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`The daily job failed: the API answered ${res.status}.`);
  console.log('Daily job done:', await res.text());
});
