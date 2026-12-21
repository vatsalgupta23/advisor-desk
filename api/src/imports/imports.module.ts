import { Module } from '@nestjs/common';
import { HoldingsModule } from '../holdings/holdings.module';
import { ImportsResolver } from './imports.resolver';

@Module({
  imports: [HoldingsModule],
  providers: [ImportsResolver],
})
export class ImportsModule {}
