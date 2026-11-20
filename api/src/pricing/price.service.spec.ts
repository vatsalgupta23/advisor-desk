import { ConfigService } from '@nestjs/config';
import { PriceService, PriceSource } from './price.service';

/** Builds a PriceService with an API key and a fake `fetch` we control. */
function setup(responses: Array<{ status: number; body?: unknown } | 'network-error'>) {
  const config = { get: (key: string, fallback?: unknown) => ({ FMP_API_KEY: 'test-key', PRICE_CACHE_SECONDS: 0 } as any)[key] ?? fallback };
  const service = new PriceService(config as unknown as ConfigService);

  const fetchMock = jest.fn(async () => {
    const next = responses.shift();
    if (!next || next === 'network-error') throw new TypeError('fetch failed');
    return { ok: next.status < 400, status: next.status, json: async () => next.body } as Response;
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return { service, fetchMock };
}

describe('PriceService', () => {
  it('returns a live price from the provider', async () => {
    const { service } = setup([{ status: 200, body: [{ symbol: 'AAPL', price: 230.1 }] }]);
    const quote = await service.getQuote('aapl');
    expect(quote).toMatchObject({ ticker: 'AAPL', price: 230.1, source: PriceSource.LIVE });
  });

  it('retries a rate limit (429) and then succeeds', async () => {
    const { service, fetchMock } = setup([{ status: 429 }, { status: 200, body: [{ price: 99 }] }]);
    const quote = await service.getQuote('KO');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(quote.source).toBe(PriceSource.LIVE);
  });

  it('does not retry an auth error (401) and falls back to demo data', async () => {
    const { service, fetchMock } = setup([{ status: 401 }]);
    const quote = await service.getQuote('MSFT');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(quote.source).toBe(PriceSource.DEMO);
  });

  it('serves the last good price as STALE when the provider goes down', async () => {
    const { service } = setup([
      { status: 200, body: [{ price: 50 }] }, // first call works
      'network-error', 'network-error', 'network-error', // then 3 failed attempts
    ]);
    await service.getQuote('VTI');
    const quote = await service.getQuote('VTI');
    expect(quote).toMatchObject({ price: 50, source: PriceSource.STALE });
  });

  it('rejects a response with no usable price instead of showing $0', async () => {
    const { service } = setup([{ status: 200, body: [] }]);
    const quote = await service.getQuote('BND');
    expect(quote.source).toBe(PriceSource.DEMO);
    expect(quote.price).toBeGreaterThan(0);
  });

  it('makes one request when many callers ask for the same ticker at once', async () => {
    const { service, fetchMock } = setup([{ status: 200, body: [{ price: 10 }] }]);
    await Promise.all([service.getQuote('JPM'), service.getQuote('JPM'), service.getQuote('jpm')]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
