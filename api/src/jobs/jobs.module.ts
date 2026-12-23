import { Module } from '@nestjs/common';
import { SnapshotsModule } from '../snapshots/snapshots.module';
import { JobsController } from './jobs.controller';

@Module({ imports: [SnapshotsModule], controllers: [JobsController] })
export class JobsModule {}
