import { describe, expect, it } from 'vitest';
import { apiUrl, dailyJobUrl, trustProxyHeaders } from './api-config';

describe('apiUrl', () => {
  it('uses the private binding address, with or without a trailing slash', () => {
    expect(apiUrl({ API_INTERNAL_URL: 'https://api.internal' })).toBe('https://api.internal/graphql');
    expect(apiUrl({ API_INTERNAL_URL: 'https://api.internal/', API_URL: 'http://other/graphql' })).toBe('https://api.internal/graphql');
  });

  it('keeps a path prefix in the private address', () => {
    expect(apiUrl({ API_INTERNAL_URL: 'https://api.internal/v1/' })).toBe('https://api.internal/v1/graphql');
  });

  it('names the setting when the private address is malformed', () => {
    for (const bad of ['api.internal:4000', 'https://', 'nonsense']) {
      expect(() => apiUrl({ API_INTERNAL_URL: bad })).toThrow(/API_INTERNAL_URL must be/);
    }
  });

  it('falls back to API_URL, then to the local API', () => {
    expect(apiUrl({ API_URL: 'http://api:4000/graphql' })).toBe('http://api:4000/graphql');
    expect(apiUrl({ API_INTERNAL_URL: '', API_URL: '' })).toBe('http://localhost:4000/graphql');
    expect(apiUrl({})).toBe('http://localhost:4000/graphql');
  });
});

describe('dailyJobUrl', () => {
  it('sits next to the GraphQL endpoint', () => {
    expect(dailyJobUrl({ API_INTERNAL_URL: 'https://api.internal' })).toBe('https://api.internal/internal/daily-job');
    expect(dailyJobUrl({ API_INTERNAL_URL: 'https://api.internal/v1' })).toBe('https://api.internal/v1/internal/daily-job');
    expect(dailyJobUrl({ API_URL: 'http://api:4000/graphql' })).toBe('http://api:4000/internal/daily-job');
  });
});

describe('trustProxyHeaders', () => {
  it('is off by default, on for Vercel, and an explicit value wins', () => {
    expect(trustProxyHeaders({})).toBe(false);
    expect(trustProxyHeaders({ VERCEL: '1' })).toBe(true);
    expect(trustProxyHeaders({ VERCEL: '1', TRUST_PROXY_HEADERS: 'false' })).toBe(false);
    expect(trustProxyHeaders({ TRUST_PROXY_HEADERS: 'true' })).toBe(true);
  });
});
