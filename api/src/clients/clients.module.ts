import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from './client.entity';
import { ClientsService } from './clients.service';
import { ClientsResolver } from './clients.resolver';
import { HoldingsModule } from '../holdings/holdings.module';
import { PortfolioModule } from '../portfolio/portfolio.module';
import { SnapshotsModule } from '../snapshots/snapshots.module';

@Module({
  imports: [TypeOrmModule.forFeature([Client]), HoldingsModule, PortfolioModule, SnapshotsModule],
  providers: [ClientsService, ClientsResolver],
  exports: [ClientsService],
})
export class ClientsModule {}
