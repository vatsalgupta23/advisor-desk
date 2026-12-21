import { describe, expect, it } from 'vitest';
import { proxyDecision } from './proxy-decision';

const d = (pathname: string, hasSession: boolean, search = '') => proxyDecision({ pathname, search, hasSession });

describe('proxyDecision', () => {
  it('sends signed-out visitors to /sign-in', () => {
    expect(d('/', false)).toEqual({ kind: 'redirect', to: '/sign-in' });
    expect(d('/clients/x', false)).toEqual({ kind: 'redirect', to: '/sign-in' });
  });
  it('lets signed-out visitors open the auth pages', () => {
    expect(d('/sign-in', false)).toEqual({ kind: 'next', stripSessionCookie: false, clearSessionCookie: false });
    expect(d('/sign-up', false)).toEqual({ kind: 'next', stripSessionCookie: false, clearSessionCookie: false });
    expect(d('/sign-in', false, '?expired=1')).toEqual({ kind: 'next', stripSessionCookie: false, clearSessionCookie: false });
  });
  it('sends signed-in visitors away from the auth pages', () => {
    expect(d('/sign-in', true)).toEqual({ kind: 'redirect', to: '/' });
    expect(d('/sign-up', true)).toEqual({ kind: 'redirect', to: '/' });
  });
  it('passes signed-in visitors through on other pages', () => {
    expect(d('/', true)).toEqual({ kind: 'next', stripSessionCookie: false, clearSessionCookie: false });
    expect(d('/clients/x', true)).toEqual({ kind: 'next', stripSessionCookie: false, clearSessionCookie: false });
  });
  it('clears a stale cookie on /sign-in?expired=1 and hides it from the app', () => {
    expect(d('/sign-in', true, '?expired=1')).toEqual({ kind: 'clear-and-next', stripSessionCookie: true, clearSessionCookie: true });
  });
  it('gates look-alike paths', () => {
    expect(d('/sign-in-foo', false)).toEqual({ kind: 'redirect', to: '/sign-in' });
    expect(d('/SIGN-IN', false)).toEqual({ kind: 'redirect', to: '/sign-in' });
    expect(d('/sign-in-foo', true)).toEqual({ kind: 'next', stripSessionCookie: false, clearSessionCookie: false });
  });
  it('only treats expired on /sign-in, not /sign-up', () => {
    expect(d('/sign-up', true, '?expired=1')).toEqual({ kind: 'redirect', to: '/' });
  });
});
