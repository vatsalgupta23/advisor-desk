import { Injectable } from '@nestjs/common';
import { Holding } from '../holdings/holding.entity';
import { PriceService, PriceSource } from '../pricing/price.service';
import { calculatePortfolio } from './portfolio.calc';
import { PortfolioSummary } from './portfolio.models';

/** Joins stored holdings with current prices, then hands off to the pure math. */
@Injectable()
export class PortfolioService {
  constructor(private readonly prices: PriceService) {}

  async summarize(holdings: Holding[]): Promise<PortfolioSummary> {
    const quotes = await this.prices.getQuotes(holdings.map((h) => h.ticker));

    const result = calculatePortfolio(
      holdings.map((h) => ({
        ticker: h.ticker,
        shares: h.shares,
        costBasisPerShare: h.costBasisPerShare,
        price: quotes.get(h.ticker)!.price,
      })),
    );

    const holdingByTicker = new Map(holdings.map((h) => [h.ticker, h]));
    const positions = result.positions.map((p) => ({
      ...p,
      holdingId: holdingByTicker.get(p.ticker)!.id,
      priceSource: quotes.get(p.ticker)!.source,
    }));

    return {
      ...result,
      positions,
      hasUnreliablePrices: positions.some(
        (p) => p.priceSource === PriceSource.STALE || p.priceSource === PriceSource.DEMO,
      ),
    };
  }
}
