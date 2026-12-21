import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SnapshotsService, todayUtc } from './snapshots.service';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Takes today's snapshot at startup and then every hour. Re-running is harmless (upsert), and a restart
 * or a missed hour just means a later run fills the day in. Disabled with SNAPSHOT_SCHEDULER=false.
 */
@Injectable()
export class SnapshotScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SnapshotScheduler.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly snapshots: SnapshotsService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<boolean>('SNAPSHOT_SCHEDULER') === false) return;
    void this.run();
    this.timer = setInterval(() => void this.run(), HOUR_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Never throws. */
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.snapshots.snapshotAll(todayUtc());
    } catch (err) {
      this.logger.error(`Snapshot run failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.running = false;
    }
  }
}
