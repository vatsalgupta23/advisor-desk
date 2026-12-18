import { hashPassword, verifyPassword } from './password';

describe('password helpers', () => {
  it('hashes with the scrypt format and never returns the plain text', async () => {
    const h = await hashPassword('correct horse battery');
    expect(h).not.toBe('correct horse battery');
    expect(h.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(h.split('$')).toHaveLength(6);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const h = await hashPassword('correct horse battery');
    await expect(verifyPassword('correct horse battery', h)).resolves.toBe(true);
    await expect(verifyPassword('wrong horse battery', h)).resolves.toBe(false);
  });

  it('returns false for a null stored hash', async () => {
    await expect(verifyPassword('anything at all', null)).resolves.toBe(false);
  });

  it('returns false for a malformed stored hash', async () => {
    await expect(verifyPassword('x', 'not-a-hash')).resolves.toBe(false);
  });

  it('produces different hashes for the same password', async () => {
    const [a, b] = await Promise.all([hashPassword('same password 123'), hashPassword('same password 123')]);
    expect(a).not.toBe(b);
  });
});
