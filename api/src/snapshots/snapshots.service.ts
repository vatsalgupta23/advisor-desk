import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Client } from '../clients/client.entity';
import { Holding } from '../holdings/holding.entity';
import { PortfolioService } from '../portfolio/portfolio.service';
import { PriceSource } from '../pricing/price.service';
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

/** Postgres foreign_key_violation: the client was deleted while the run was in progress. */
const FK_VIOLATION = '23503';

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
    private readonly config: ConfigService,
  ) {}

  /**
   * Records every client's portfolio totals for `date` (YYYY-MM-DD, UTC). Safe to run twice on the same
   * day or from two instances at once: the unique (clientId, date) index plus ON CONFLICT DO UPDATE
   * keep one row per client per day, and the latest value wins. Returns the number of rows written.
   * When a live price key is set, a client with any position priced from the built-in demo fallback is
   * skipped (a made-up price would become history); a stale last-good price is still recorded.
   * A client deleted mid-run is logged and skipped; the run goes on.
   */
  async snapshotAll(date: string): Promise<number> {
    let written = 0;
    const liveKey = Boolean(this.config.get<string>('FMP_API_KEY'));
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

      const computed = await Promise.all(
        ids.map(async (clientId) => {
          const summary = await this.portfolio.summarize(byClient.get(clientId) ?? []);
          if (liveKey && summary.positions.some((p) => p.priceSource === PriceSource.DEMO)) {
            this.logger.warn(`Snapshot for ${date}: skipped client ${clientId}, a position has only a demo price`);
            return null;
          }
          return {
            clientId,
            date,
            marketValue: round2(summary.totalMarketValue),
            costBasis: round2(summary.totalCostBasis),
          };
        }),
      );
      const rows = computed.filter((r): r is NonNullable<typeof r> => r !== null);

      written += await this.writeBatch(rows, date);
      if (batch.length < BATCH_SIZE) break;
    }
    this.logger.log(`Snapshot for ${date}: ${written} client(s)`);
    return written;
  }

  /** Upserts one batch; returns rows written. A failing batch is retried row by row so one deleted client costs only its own row. */
  private async writeBatch(rows: { clientId: string; date: string; marketValue: number; costBasis: number }[], date: string): Promise<number> {
    if (rows.length === 0) return 0;
    const upsert = (values: typeof rows) =>
      this.snapshots
        .createQueryBuilder()
        .insert()
        .into(PortfolioSnapshot)
        .values(values)
        .orUpdate(['marketValue', 'costBasis'], ['clientId', 'date'])
        .execute();
    try {
      await upsert(rows);
      return rows.length;
    } catch (e) {
      if ((e as { code?: string }).code !== FK_VIOLATION) {
        this.logger.error(`Snapshot for ${date}: a batch of ${rows.length} failed: ${(e as Error).message}`);
        return 0;
      }
    }
    let written = 0;
    for (const row of rows) {
      try {
        await upsert([row]);
        written += 1;
      } catch (e) {
        this.logger.warn(`Snapshot for ${date}: skipped client ${row.clientId}: ${(e as Error).message}`);
      }
    }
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
