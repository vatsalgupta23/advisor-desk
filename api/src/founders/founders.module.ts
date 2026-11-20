import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FounderProfile } from './founder-profile.entity';
import { FoundersService } from './founders.service';
import { FoundersResolver } from './founders.resolver';
import { ClientFounderResolver } from './client-founder.resolver';
import { ClientsModule } from '../clients/clients.module';
import { PortfolioModule } from '../portfolio/portfolio.module';

@Module({
  imports: [TypeOrmModule.forFeature([FounderProfile]), ClientsModule, PortfolioModule],
  providers: [FoundersService, FoundersResolver, ClientFounderResolver],
})
export class FoundersModule {}
