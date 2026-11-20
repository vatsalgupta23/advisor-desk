import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import DataLoader from 'dataloader';
import { In, Repository } from 'typeorm';
import { Holding } from './holding.entity';
import { AddHoldingInput } from './dto/add-holding.input';

@Injectable()
export class HoldingsService {
  constructor(@InjectRepository(Holding) private readonly repo: Repository<Holding>) {}

  /**
   * The N+1 fix. Without this, a query for 20 clients and their portfolios runs
   * 1 query for clients + 20 queries for holdings. The DataLoader collects every
   * clientId asked for in the same tick and runs ONE `WHERE clientId IN (...)` query.
   * A new loader is created per GraphQL request (see app.module.ts) so data never
   * leaks between requests.
   */
  createLoader(): DataLoader<string, Holding[]> {
    return new DataLoader(async (clientIds: readonly string[]) => {
      const rows = await this.repo.find({ where: { clientId: In([...clientIds]) } });
      // DataLoader requires results in the same order as the keys.
      return clientIds.map((id) => rows.filter((h) => h.clientId === id));
    });
  }

  /** Adds shares. If the client already owns the ticker, merges into one position at a weighted-average cost. */
  async add(input: AddHoldingInput): Promise<Holding> {
    const ticker = input.ticker.toUpperCase();
    const existing = await this.repo.findOne({ where: { clientId: input.clientId, ticker } });

    if (existing) {
      const totalShares = existing.shares + input.shares;
      existing.costBasisPerShare =
        (existing.shares * existing.costBasisPerShare + input.shares * input.costBasisPerShare) / totalShares;
      existing.shares = totalShares;
      return this.repo.save(existing);
    }
    return this.repo.save(this.repo.create({ ...input, ticker }));
  }

  async remove(id: string): Promise<boolean> {
    const result = await this.repo.delete(id);
    if (!result.affected) throw new NotFoundException(`Holding ${id} not found`);
    return true;
  }
}
