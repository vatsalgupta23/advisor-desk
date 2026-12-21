import { describe, expect, it } from 'vitest';
import { clientIp, validIp } from './client-ip';

const h = (o: Record<string, string>) => new Headers(o);

describe('clientIp', () => {
  it('returns nothing when proxy headers are not trusted', () => {
    expect(clientIp(h({ 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '5.6.7.8' }), false)).toBeUndefined();
  });
  it('uses the rightmost x-forwarded-for entry', () => {
    expect(clientIp(h({ 'x-forwarded-for': '9.9.9.9, 8.8.8.8, 1.2.3.4' }), true)).toBe('1.2.3.4');
  });
  it('falls back to x-real-ip only when x-forwarded-for is absent', () => {
    expect(clientIp(h({ 'x-real-ip': '5.6.7.8' }), true)).toBe('5.6.7.8');
    expect(clientIp(h({ 'x-forwarded-for': 'garbage', 'x-real-ip': '5.6.7.8' }), true)).toBeUndefined();
  });
  it('returns nothing without headers', () => {
    expect(clientIp(h({}), true)).toBeUndefined();
  });
  it('rejects garbage, ip:port, bracketed IPv6 and empty entries', () => {
    expect(clientIp(h({ 'x-forwarded-for': 'not-an-ip' }), true)).toBeUndefined();
    expect(clientIp(h({ 'x-forwarded-for': '1.2.3.4:5678' }), true)).toBeUndefined();
    expect(clientIp(h({ 'x-forwarded-for': '[2001:db8::1]' }), true)).toBeUndefined();
    expect(clientIp(h({ 'x-forwarded-for': '1.2.3.4,' }), true)).toBeUndefined();
    expect(clientIp(h({ 'x-forwarded-for': '' }), true)).toBeUndefined();
    expect(validIp('1.2.3.4'.padEnd(60, '0'))).toBeUndefined();
  });
  it('accepts IPv6 and IPv4-mapped IPv6', () => {
    expect(clientIp(h({ 'x-forwarded-for': '2001:db8::1' }), true)).toBe('2001:db8::1');
    expect(clientIp(h({ 'x-forwarded-for': '::ffff:1.2.3.4' }), true)).toBe('::ffff:1.2.3.4');
  });
});
