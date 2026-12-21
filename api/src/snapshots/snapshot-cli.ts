/**
 * Takes today's portfolio snapshot once and exits. Run with: npm run snapshot (built) or npm run snapshot:dev.
 * Handy for a platform cron job or a manual backfill of today. Exits non-zero on failure.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';

// The in-process timer must not also start in this one-shot process. Set before AppModule is imported.
process.env.SNAPSHOT_SCHEDULER = 'false';

async function main(): Promise<void> {
  const { AppModule } = await import('../app.module');
  const { SnapshotsService, todayUtc } = await import('./snapshots.service');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  try {
    const count = await app.get(SnapshotsService).snapshotAll(todayUtc());
    console.log(`Snapshot written for ${count} client(s).`);
  } finally {
    await app.close();
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
