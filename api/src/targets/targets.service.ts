import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { lockOwnedClient } from '../clients/clients.service';
import { Holding } from '../holdings/holding.entity';
import { PortfolioService } from '../portfolio/portfolio.service';
import { PriceService } from '../pricing/price.service';
import { SetTargetAllocationInput } from './dto/set-target-allocation.input';
import { rebalance } from './rebalance.calc';
import { TargetAllocation } from './target-allocation.entity';
import { RebalancePlan } from './targets.models';

@Injectable()
export class TargetsService {
  constructor(
    @InjectRepository(TargetAllocation) private readonly repo: Repository<TargetAllocation>,
    private readonly dataSource: DataSource,
    private readonly portfolio: PortfolioService,
    private readonly prices: PriceService,
  ) {}

  /** Used by Client.targetAllocation, which only runs under an advisor-scoped client. */
  findByClient(clientId: string): Promise<TargetAllocation[]> {
    return this.repo.find({ where: { clientId }, order: { targetPct: 'DESC', ticker: 'ASC' } });
  }

  /** Replaces the whole target in one transaction. An empty list clears it. */
  async replace(advisorId: string, input: SetTargetAllocationInput): Promise<TargetAllocation[]> {
    return this.dataSource.transaction(async (manager) => {
      await lockOwnedClient(manager, advisorId, input.clientId);
      const repo = manager.getRepository(TargetAllocation);
      await repo.delete({ clientId: input.clientId });
      if (input.targets.length === 0) return [];
      const rows = input.targets.map((t) =>
        repo.create({ clientId: input.clientId, ticker: t.ticker.toUpperCase(), targetPct: t.targetPct }),
      );
      await repo.insert(rows);
      return repo.find({ where: { clientId: input.clientId }, order: { targetPct: 'DESC', ticker: 'ASC' } });
    });
  }

  /** Gathers positions and prices, then hands off to the pure math. Null when there is no target. */
  async plan(holdings: Holding[], targets: TargetAllocation[]): Promise<RebalancePlan | null> {
    if (targets.length === 0) return null;
    const summary = await this.portfolio.summarize(holdings);
    const held = new Set(summary.positions.map((p) => p.ticker));
    const unheld = targets.map((t) => t.ticker).filter((t) => !held.has(t));
    const prices = new Map<string, number>();
    for (const [ticker, quote] of await this.prices.getQuotes(unheld)) prices.set(ticker, quote.price);
    return rebalance(summary.positions, targets, prices) as RebalancePlan;
  }
}
