import { ParseUUIDPipe } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Args, Context, ID, Int, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { Client } from './client.entity';
import { ClientsService } from './clients.service';
import { CreateClientInput } from './dto/create-client.input';
import { Holding } from '../holdings/holding.entity';
import { HoldingsService } from '../holdings/holdings.service';
import { AddHoldingInput } from '../holdings/dto/add-holding.input';
import { UpdateHoldingInput } from '../holdings/dto/update-holding.input';
import { PortfolioSummary } from '../portfolio/portfolio.models';
import { PortfolioService } from '../portfolio/portfolio.service';
import { IntRangePipe } from '../common/int-range.pipe';
import { SnapshotsService } from '../snapshots/snapshots.service';
import { ValuePoint } from '../snapshots/snapshots.models';
import { CurrentAdvisor } from '../auth/current-advisor.decorator';
import type { Advisor } from '../auth/advisor.entity';
import type { GqlContext } from '../graphql-context';

/**
 * Resolvers are the GraphQL version of controllers.
 *  @Query / @Mutation  -> top-level operations
 *  @ResolveField       -> fields on Client that are fetched only when the query asks for them
 */
@Resolver(() => Client)
export class ClientsResolver {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly holdingsService: HoldingsService,
    private readonly portfolioService: PortfolioService,
    private readonly snapshotsService: SnapshotsService,
  ) {}

  @Query(() => [Client], { name: 'clients' })
  findClients(@CurrentAdvisor() advisor: Advisor): Promise<Client[]> {
    return this.clientsService.findAll(advisor.id);
  }

  @Query(() => Client, { name: 'client' })
  findClient(
    @CurrentAdvisor() advisor: Advisor,
    @Args('id', { type: () => ID }, new ParseUUIDPipe()) id: string,
  ): Promise<Client> {
    return this.clientsService.findOne(advisor.id, id);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => Client)
  createClient(@CurrentAdvisor() advisor: Advisor, @Args('input') input: CreateClientInput): Promise<Client> {
    return this.clientsService.create(advisor.id, input);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => Holding)
  addHolding(@CurrentAdvisor() advisor: Advisor, @Args('input') input: AddHoldingInput): Promise<Holding> {
    return this.holdingsService.add(advisor.id, input);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => Holding)
  updateHolding(@CurrentAdvisor() advisor: Advisor, @Args('input') input: UpdateHoldingInput): Promise<Holding> {
    return this.holdingsService.update(advisor.id, input);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => Boolean)
  removeHolding(
    @CurrentAdvisor() advisor: Advisor,
    @Args('id', { type: () => ID }, new ParseUUIDPipe()) id: string,
  ): Promise<boolean> {
    return this.holdingsService.remove(advisor.id, id);
  }

  // ---- Fields on Client (only run when the query selects them) ----

  @ResolveField('holdings', () => [Holding])
  getHoldings(@Parent() client: Client, @Context() ctx: GqlContext): Promise<Holding[]> {
    return ctx.loaders.holdingsByClient.load(client.id);
  }

  @ResolveField('portfolio', () => PortfolioSummary)
  async getPortfolio(@Parent() client: Client, @Context() ctx: GqlContext): Promise<PortfolioSummary> {
    const holdings = await ctx.loaders.holdingsByClient.load(client.id); // batched across all clients
    return this.portfolioService.summarize(holdings);
  }

  /** Daily portfolio totals, oldest first. The parent client was already owner-checked by client/clients. */
  @ResolveField('valueHistory', () => [ValuePoint])
  async getValueHistory(
    @Parent() client: Client,
    @Args('days', { type: () => Int, defaultValue: 180 }, new IntRangePipe('days', 1, 730)) days: number,
  ): Promise<ValuePoint[]> {
    const rows = await this.snapshotsService.history(client.id, days);
    return rows.map((r) => ({ date: r.date, marketValue: r.marketValue, costBasis: r.costBasis }));
  }

  // Client.founderProfile is resolved in founders/client-founder.resolver.ts,
  // so this module doesn't depend on the founders module.
}
