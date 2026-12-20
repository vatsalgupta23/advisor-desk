import { createSessionToken, readSessionToken } from './session-token';

const SECRET = 'a-test-secret-that-is-long-enough-0000'; // gitleaks:allow (test-only value)

function flip(s: string, i: number): string {
  const c = s[i] === 'A' ? 'B' : 'A';
  return s.slice(0, i) + c + s.slice(i + 1);
}

describe('session token', () => {
  it('round trips to the same tokenHash', () => {
    const { cookieValue, tokenHash } = createSessionToken(SECRET);
    expect(readSessionToken(cookieValue, SECRET)).toEqual({ tokenHash });
  });

  it('tokenHash is 64 hex chars and not contained in the cookie value', () => {
    const { cookieValue, tokenHash } = createSessionToken(SECRET);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(cookieValue).not.toContain(tokenHash);
  });

  it('generates a different token each time', () => {
    expect(createSessionToken(SECRET).cookieValue).not.toBe(createSessionToken(SECRET).cookieValue);
  });

  it('rejects a tampered token or HMAC', () => {
    const { cookieValue } = createSessionToken(SECRET);
    const dot = cookieValue.indexOf('.');
    expect(readSessionToken(flip(cookieValue, 0), SECRET)).toBeNull();
    expect(readSessionToken(flip(cookieValue, dot + 1), SECRET)).toBeNull();
  });

  it('rejects garbage', () => {
    expect(readSessionToken('abc', SECRET)).toBeNull();
    expect(readSessionToken('', SECRET)).toBeNull();
    expect(readSessionToken('.', SECRET)).toBeNull();
    expect(readSessionToken('a.b.c', SECRET)).toBeNull();
    expect(readSessionToken('!!!.???', SECRET)).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    const { cookieValue } = createSessionToken('some-other-secret-that-is-long-enough-1');
    expect(readSessionToken(cookieValue, SECRET)).toBeNull();
  });
});
