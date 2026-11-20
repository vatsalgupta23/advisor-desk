import { Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module';
import { PortfolioService } from './portfolio.service';

@Module({
  imports: [PricingModule],
  providers: [PortfolioService],
  exports: [PortfolioService],
})
export class PortfolioModule {}
