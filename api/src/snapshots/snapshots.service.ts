import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Client } from '../clients/client.entity';
import { Holding } from '../holdings/holding.entity';
import { PortfolioService } from '../portfolio/portfolio.service';
import { PortfolioSnapshot } from './portfolio-snapshot.entity';

const BATCH_SIZE = 100;

/** Today's calendar date in UTC, YYYY-MM-DD. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The date `days - 1` days before `today`, so a window of `days` days includes today. */
export function windowStart(today: string, days: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (days - 1));
  return d.toISOString().slice(0, 10);
}

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

@Injectable()
export class SnapshotsService {
  private readonly logger = new Logger(SnapshotsService.name);

  constructor(
    @InjectRepository(PortfolioSnapshot) private readonly snapshots: Repository<PortfolioSnapshot>,
    @InjectRepository(Client) private readonly clients: Repository<Client>,
    @InjectRepository(Holding) private readonly holdings: Repository<Holding>,
    private readonly portfolio: PortfolioService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Records every client's portfolio totals for `date` (YYYY-MM-DD, UTC). Safe to run twice on the same
   * day or from two instances at once: the unique (clientId, date) index plus ON CONFLICT DO UPDATE
   * keep one row per client per day, and the latest value wins. Returns the number of rows written.
   */
  async snapshotAll(date: string): Promise<number> {
    let written = 0;
    let after: string | null = null;
    for (;;) {
      const qb = this.clients.createQueryBuilder('c').select('c.id', 'id').orderBy('c.id', 'ASC').limit(BATCH_SIZE);
      if (after) qb.where('c.id > :after', { after });
      const batch: { id: string }[] = await qb.getRawMany();
      if (batch.length === 0) break;
      const ids = batch.map((b) => b.id);
      after = ids[ids.length - 1];

      const holdings = await this.holdings
        .createQueryBuilder('h')
        .where('h.clientId IN (:...ids)', { ids })
        .getMany();
      const byClient = new Map<string, Holding[]>(ids.map((id) => [id, []]));
      for (const h of holdings) byClient.get(h.clientId)?.push(h);

      const rows = await Promise.all(
        ids.map(async (clientId) => {
          const summary = await this.portfolio.summarize(byClient.get(clientId) ?? []);
          return {
            clientId,
            date,
            marketValue: round2(summary.totalMarketValue),
            costBasis: round2(summary.totalCostBasis),
          };
        }),
      );

      await this.snapshots
        .createQueryBuilder()
        .insert()
        .into(PortfolioSnapshot)
        .values(rows)
        .orUpdate(['marketValue', 'costBasis'], ['clientId', 'date'])
        .execute();
      written += rows.length;
      if (batch.length < BATCH_SIZE) break;
    }
    this.logger.log(`Snapshot for ${date}: ${written} client(s)`);
    return written;
  }

  /** Oldest first. The caller has already established that the advisor owns `clientId`. */
  history(clientId: string, days: number, today: string = todayUtc()): Promise<PortfolioSnapshot[]> {
    return this.snapshots
      .createQueryBuilder('s')
      .where('s.clientId = :clientId', { clientId })
      .andWhere('s.date >= :from', { from: windowStart(today, days) })
      .andWhere('s.date <= :today', { today })
      .orderBy('s.date', 'ASC')
      .getMany();
  }
}
