import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

const TOKEN_BYTES = 32;
const B64URL = /^[A-Za-z0-9_-]+$/;

const sign = (token: string, secret: string): string =>
  createHmac('sha256', secret).update(token).digest('base64url');

const sha256Hex = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Cookie value is `<token>.<HMAC>`; only sha256(token) is stored in the database. */
export function createSessionToken(secret: string): { cookieValue: string; tokenHash: string } {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  return { cookieValue: `${token}.${sign(token, secret)}`, tokenHash: sha256Hex(token) };
}

export function readSessionToken(cookieValue: string, secret: string): { tokenHash: string } | null {
  if (typeof cookieValue !== 'string') return null;
  const parts = cookieValue.split('.');
  if (parts.length !== 2) return null;
  const [token, mac] = parts;
  if (!B64URL.test(token) || !B64URL.test(mac)) return null;
  if (Buffer.from(token, 'base64url').length !== TOKEN_BYTES) return null;
  const expected = Buffer.from(sign(token, secret));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return { tokenHash: sha256Hex(token) };
}
