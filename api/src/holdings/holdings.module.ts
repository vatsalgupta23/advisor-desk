import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Holding } from './holding.entity';
import { HoldingsService } from './holdings.service';

@Module({
  imports: [TypeOrmModule.forFeature([Holding])],
  providers: [HoldingsService],
  exports: [HoldingsService],
})
export class HoldingsModule {}
