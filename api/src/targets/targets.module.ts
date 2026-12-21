import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PortfolioModule } from '../portfolio/portfolio.module';
import { PricingModule } from '../pricing/pricing.module';
import { ClientTargetsResolver } from './client-targets.resolver';
import { TargetAllocation } from './target-allocation.entity';
import { TargetsResolver } from './targets.resolver';
import { TargetsService } from './targets.service';

@Module({
  imports: [TypeOrmModule.forFeature([TargetAllocation]), PortfolioModule, PricingModule],
  providers: [TargetsService, TargetsResolver, ClientTargetsResolver],
  exports: [TargetsService],
})
export class TargetsModule {}
