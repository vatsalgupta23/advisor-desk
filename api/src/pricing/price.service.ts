import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { registerEnumType } from '@nestjs/graphql';

/** Where a price came from, so the UI can be honest with the advisor. */
export enum PriceSource {
  LIVE = 'LIVE', // fresh from the data provider
  CACHED = 'CACHED', // from the provider, reused within the cache window
  STALE = 'STALE', // provider failed; showing the last good price we had
  DEMO = 'DEMO', // no API key / no data; built-in demo price
}
registerEnumType(PriceSource, { name: 'PriceSource' });

export interface Quote {
  ticker: string;
  price: number;
  source: PriceSource;
  fetchedAt: Date;
}

/** Thrown for errors worth retrying (rate limit, server error, timeout). */
class RetryableError extends Error {}

/** Demo prices so the app runs without an API key (and in tests / interviews). */
const DEMO_PRICES: Record<string, number> = {
  AAPL: 228.5, MSFT: 431.2, NVDA: 138.9, GOOGL: 176.4, AMZN: 201.3,
  VTI: 289.7, VXUS: 63.1, BND: 72.4, SPY: 578.2, JPM: 224.6, KO: 69.8,
};

/** The built-in demo price for a ticker. Unknown tickers get a stable made-up price derived from the letters. */
export function demoPrice(ticker: string): number {
  return DEMO_PRICES[ticker] ?? 20 + ([...ticker].reduce((s, c) => s + c.charCodeAt(0), 0) % 180);
}

@Injectable()
export class PriceService {
  private readonly logger = new Logger(PriceService.name);
  private readonly apiKey: string;
  private readonly cacheMs: number;
  /** Last good quote per ticker. Used for the cache AND as a fallback when the provider is down. */
  private readonly lastGood = new Map<string, Quote>();
  /** Requests already on the wire, so 10 resolvers asking for AAPL at once make ONE call. */
  private readonly inFlight = new Map<string, Promise<Quote>>();

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('FMP_API_KEY', '');
    this.cacheMs = Number(config.get('PRICE_CACHE_SECONDS', 60)) * 1000;
  }

  /** Get prices for many tickers at once. Never throws: a failed ticker falls back. */
  async getQuotes(tickers: string[]): Promise<Map<string, Quote>> {
    const unique = [...new Set(tickers.map((t) => t.toUpperCase()))];
    const quotes = await Promise.all(unique.map((t) => this.getQuote(t)));
    return new Map(quotes.map((q) => [q.ticker, q]));
  }

  async getQuote(ticker: string): Promise<Quote> {
    ticker = ticker.toUpperCase();

    const cached = this.lastGood.get(ticker);
    if (cached && cached.source !== PriceSource.DEMO && Date.now() - cached.fetchedAt.getTime() < this.cacheMs) {
      return { ...cached, source: PriceSource.CACHED };
    }
    if (!this.apiKey) return this.demoQuote(ticker);

    // De-duplicate concurrent requests for the same ticker.
    const pending = this.inFlight.get(ticker);
    if (pending) return pending;

    const request = this.fetchWithFallback(ticker).finally(() => this.inFlight.delete(ticker));
    this.inFlight.set(ticker, request);
    return request;
  }

  private async fetchWithFallback(ticker: string): Promise<Quote> {
    try {
      const price = await this.withRetry(() => this.fetchFromFmp(ticker), 3);
      const quote: Quote = { ticker, price, source: PriceSource.LIVE, fetchedAt: new Date() };
      this.lastGood.set(ticker, quote);
      return quote;
    } catch (err) {
      this.logger.warn(`Price lookup failed for ${ticker}: ${(err as Error).message}`);
      const previous = this.lastGood.get(ticker);
      if (previous) return { ...previous, source: PriceSource.STALE };
      return this.demoQuote(ticker);
    }
  }

  /** Calls Financial Modeling Prep's stable quote endpoint for one ticker. */
  private async fetchFromFmp(ticker: string): Promise<number> {
    const url = `https://financialmodelingprep.com/stable/quote?symbol=${encodeURIComponent(ticker)}&apikey=${this.apiKey}`;

    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    } catch (err) {
      throw new RetryableError(`network error or timeout (${(err as Error).name})`);
    }

    if (res.status === 429 || res.status >= 500) throw new RetryableError(`HTTP ${res.status}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`); // 401/403/404: retrying won't help

    // Parse defensively: providers change shapes, and bad data must not reach an advisor.
    const body: unknown = await res.json();
    const first = Array.isArray(body) ? body[0] : undefined;
    const price = Number((first as { price?: unknown } | undefined)?.price);
    if (!Number.isFinite(price) || price <= 0) throw new Error('no valid price in response');
    return price;
  }

  /** Retry with exponential backoff: 200ms, 400ms, ... Only for RetryableError. */
  private async withRetry<T>(fn: () => Promise<T>, attempts: number): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fn();
      } catch (err) {
        if (!(err instanceof RetryableError) || attempt >= attempts) throw err;
        await new Promise((r) => setTimeout(r, 200 * 2 ** (attempt - 1)));
      }
    }
  }

  private demoQuote(ticker: string): Quote {
    return { ticker, price: demoPrice(ticker), source: PriceSource.DEMO, fetchedAt: new Date() };
  }
}
