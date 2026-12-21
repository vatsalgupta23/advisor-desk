import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import DataLoader from 'dataloader';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { Holding } from './holding.entity';
import { AddHoldingInput } from './dto/add-holding.input';
import { UpdateHoldingInput } from './dto/update-holding.input';
import { mergeLots, mergedLimitError } from './holding-limits';
import { lockOwnedClient } from '../clients/clients.service';

@Injectable()
export class HoldingsService {
  constructor(
    @InjectRepository(Holding) private readonly repo: Repository<Holding>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * The N+1 fix. Without this, a query for 20 clients and their portfolios runs
   * 1 query for clients + 20 queries for holdings. The DataLoader collects every
   * clientId asked for in the same tick and runs ONE `WHERE clientId IN (...)` query.
   * A new loader is created per GraphQL request (see app.module.ts) so data never
   * leaks between requests.
   */
  createLoader(): DataLoader<string, Holding[]> {
    return new DataLoader(async (clientIds: readonly string[]) => {
      const rows = await this.repo.find({
        where: { clientId: In([...clientIds]) },
      });
      // DataLoader requires results in the same order as the keys.
      return clientIds.map((id) => rows.filter((h) => h.clientId === id));
    });
  }

  /**
   * Adds shares. If the client already owns the ticker, merges into one position at a weighted-average cost.
   * Ownership check and write share one transaction; the client row is locked first so two concurrent
   * adds for the same client run one after the other and the merge never loses an update.
   */
  async add(advisorId: string, input: AddHoldingInput): Promise<Holding> {
    const ticker = input.ticker.toUpperCase();
    return this.dataSource.transaction(async (manager) => {
      await lockOwnedClient(manager, advisorId, input.clientId);
      const repo = manager.getRepository(Holding);
      // Row lock: a concurrent update or remove of this holding finishes first, so the merge never
      // overwrites it and a removed row is simply not found (no re-insert).
      const existing = await repo.findOne({
        where: { clientId: input.clientId, ticker },
        lock: { mode: 'pessimistic_write' },
      });

      if (existing) {
        const merged = mergeLots(existing, input);
        const tooBig = mergedLimitError(ticker, merged);
        if (tooBig) throw new BadRequestException(tooBig);
        Object.assign(existing, merged);
        return repo.save(existing);
      }
      return repo.save(repo.create({ ...input, ticker }));
    });
  }

  /**
   * Adds many lots for one client inside the caller's transaction (the caller has locked the client row).
   * Same merge rule as `add`: a ticker the client already holds, or that repeats in `rows`, becomes one
   * position at a weighted-average cost. Returns the number of rows applied.
   */
  async addMany(
    manager: EntityManager,
    clientId: string,
    rows: { ticker: string; shares: number; costBasisPerShare: number }[],
  ): Promise<number> {
    const repo = manager.getRepository(Holding);
    const byTicker = new Map<string, Holding>();
    // Row locks on every holding of the client (see `add`): the merge below only UPDATEs rows it found.
    for (const h of await repo.find({ where: { clientId }, lock: { mode: 'pessimistic_write' } })) byTicker.set(h.ticker, h);
    const touched = new Set<Holding>();
    for (const row of rows) {
      const ticker = row.ticker.toUpperCase();
      const held = byTicker.get(ticker);
      if (held) {
        const merged = mergeLots(held, row);
        const tooBig = mergedLimitError(ticker, merged);
        if (tooBig) throw new BadRequestException(tooBig);
        Object.assign(held, merged);
        touched.add(held);
      } else {
        const created = repo.create({
          clientId,
          ticker,
          shares: row.shares,
          costBasisPerShare: row.costBasisPerShare,
        });
        byTicker.set(ticker, created);
        touched.add(created);
      }
    }
    await repo.save([...touched]);
    return rows.length;
  }

  /**
   * Replaces a holding's shares and cost. One transaction: the holding row is locked (joined to its client,
   * filtered by advisor) so a concurrent add/update on it waits instead of overwriting.
   */
  async update(advisorId: string, input: UpdateHoldingInput): Promise<Holding> {
    return this.dataSource.transaction(async (manager) => {
      const holding = await manager
        .getRepository(Holding)
        .createQueryBuilder('holding')
        .innerJoin('holding.client', 'client')
        .where('holding.id = :id', { id: input.id })
        .andWhere('client.advisorId = :advisorId', { advisorId })
        .setLock('pessimistic_write', undefined, ['holding'])
        .getOne();
      if (!holding) throw new NotFoundException(`Holding ${input.id} not found`);
      holding.shares = input.shares;
      holding.costBasisPerShare = input.costBasisPerShare;
      return manager.getRepository(Holding).save(holding);
    });
  }

  /** One DELETE that only matches a holding whose client belongs to the advisor. */
  async remove(advisorId: string, id: string): Promise<boolean> {
    const [, affected] = (await this.repo.query(
      'DELETE FROM "holding" h USING "client" c WHERE h."id" = $1 AND h."clientId" = c."id" AND c."advisorId" = $2',
      [id, advisorId],
    )) as [unknown, number];
    if (!affected) throw new NotFoundException(`Holding ${id} not found`);
    return true;
  }
}
