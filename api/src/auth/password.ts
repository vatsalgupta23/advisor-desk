import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'crypto';

const N = 16384;
const R = 8;
const P = 1;
const KEY_LEN = 64;
const SALT_LEN = 16;

function derive(plain: string, salt: Buffer, n = N, r = R, p = P, keyLen = KEY_LEN): Promise<Buffer> {
  const opts: ScryptOptions = { N: n, r, p };
  return new Promise((resolve, reject) => {
    scrypt(plain.normalize('NFKC'), salt, keyLen, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** Format: scrypt$N$r$p$<salt b64url>$<key b64url> */
export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(SALT_LEN);
  const key = await derive(plain, salt);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

// Fixed salt for the dummy hash so a missing/malformed stored hash costs the same as a real check.
const DUMMY_SALT = Buffer.alloc(SALT_LEN, 1);

export async function verifyPassword(plain: string, stored: string | null): Promise<boolean> {
  const parts = stored ? stored.split('$') : [];
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    await derive(plain, DUMMY_SALT);
    return false;
  }
  const [, n, r, p, saltB64, keyB64] = parts;
  const salt = Buffer.from(saltB64, 'base64url');
  const expected = Buffer.from(keyB64, 'base64url');
  const params = [Number(n), Number(r), Number(p)];
  if (params.some((x) => !Number.isInteger(x) || x < 1) || expected.length === 0 || salt.length === 0) {
    await derive(plain, DUMMY_SALT);
    return false;
  }
  let actual: Buffer;
  try {
    actual = await derive(plain, salt, params[0], params[1], params[2], expected.length);
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
