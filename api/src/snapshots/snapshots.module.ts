import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from '../clients/client.entity';
import { Holding } from '../holdings/holding.entity';
import { PortfolioModule } from '../portfolio/portfolio.module';
import { PortfolioSnapshot } from './portfolio-snapshot.entity';
import { SnapshotScheduler } from './snapshot.scheduler';
import { SnapshotsService } from './snapshots.service';

@Module({
  imports: [TypeOrmModule.forFeature([PortfolioSnapshot, Client, Holding]), PortfolioModule],
  providers: [SnapshotsService, SnapshotScheduler],
  exports: [SnapshotsService],
})
export class SnapshotsModule {}
