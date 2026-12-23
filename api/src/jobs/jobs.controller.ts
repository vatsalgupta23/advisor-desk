import { Controller, Headers, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Public } from '../auth/public.decorator';
import { seedDemoData } from '../demo/demo-data';
import { SnapshotsService, todayUtc } from '../snapshots/snapshots.service';
import { isDailyJobRequest } from './job-token';

export interface DailyJobResult {
  snapshots: number;
  demoReset: boolean;
}

/**
 * Work a host's scheduler triggers once a day, for hosts where the API is not a long-running process.
 * @Public() only skips the advisor session check: the caller must present the daily job token instead.
 */
@Controller('internal')
export class JobsController {
  constructor(
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly snapshots: SnapshotsService,
  ) {}

  /** Puts the shared demo account back to its original data when DEMO_MODE is on, then records today's snapshots. Safe to repeat. */
  @Public()
  @Post('daily-job')
  @HttpCode(200)
  async daily(@Headers('authorization') authorization?: string): Promise<DailyJobResult> {
    if (!isDailyJobRequest(authorization, this.config.getOrThrow<string>('SESSION_SECRET'))) {
      throw new UnauthorizedException();
    }
    const demoReset = this.config.get<boolean>('DEMO_MODE') === true;
    if (demoReset) await seedDemoData(this.dataSource.manager);
    return { snapshots: await this.snapshots.snapshotAll(todayUtc()), demoReset };
  }
}
