import { Throttle } from '@nestjs/throttler';
import { Args, Context, Mutation, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { FounderProfile } from './founder-profile.entity';
import { FounderMetrics, UpsertFounderProfileInput } from './founder.models';
import { FoundersService } from './founders.service';
import { calculateFounder } from './founder.calc';
import { PortfolioService } from '../portfolio/portfolio.service';
import { CurrentAdvisor } from '../auth/current-advisor.decorator';
import type { Advisor } from '../auth/advisor.entity';
import { ParseIsoDatePipe } from '../common/parse-iso-date.pipe';
import type { GqlContext } from '../graphql-context';

@Resolver(() => FounderProfile)
export class FoundersResolver {
  constructor(
    private readonly foundersService: FoundersService,
    private readonly portfolioService: PortfolioService,
  ) {}

  /**
   * `metrics` is a computed field: it is only calculated if the query asks for it.
   * `asOf` lets an advisor ask "what will this look like on date X?".
   */
  @ResolveField('metrics', () => FounderMetrics)
  async getMetrics(
    @Parent() profile: FounderProfile,
    @Context() ctx: GqlContext,
    @Args('asOf', { nullable: true, description: 'YYYY-MM-DD, defaults to today' }, ParseIsoDatePipe)
    asOf?: string,
  ): Promise<FounderMetrics> {
    const holdings = await ctx.loaders.holdingsByClient.load(profile.clientId);
    const { totalMarketValue } = await this.portfolioService.summarize(holdings);
    const date = asOf ? new Date(`${asOf}T00:00:00Z`) : new Date();
    return calculateFounder(profile, totalMarketValue, date) as FounderMetrics;
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => FounderProfile)
  upsertFounderProfile(
    @CurrentAdvisor() advisor: Advisor,
    @Args('input') input: UpsertFounderProfileInput,
  ): Promise<FounderProfile> {
    return this.foundersService.upsert(advisor.id, input);
  }
}
