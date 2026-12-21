import { Context, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Client } from '../clients/client.entity';
import type { GqlContext } from '../graphql-context';
import { TargetAllocation } from './target-allocation.entity';
import { RebalancePlan } from './targets.models';
import { TargetsService } from './targets.service';

/** Adds `targetAllocation` and `rebalance` to `Client` from inside the targets module. */
@Resolver(() => Client)
export class ClientTargetsResolver {
  constructor(private readonly targets: TargetsService) {}

  @ResolveField('targetAllocation', () => [TargetAllocation])
  targetAllocation(@Parent() client: Client, @Context() ctx: GqlContext): Promise<TargetAllocation[]> {
    return ctx.loaders.targetsByClient.load(client.id);
  }

  @ResolveField('rebalance', () => RebalancePlan, { nullable: true })
  async rebalance(@Parent() client: Client, @Context() ctx: GqlContext): Promise<RebalancePlan | null> {
    const targets = await ctx.loaders.targetsByClient.load(client.id);
    if (targets.length === 0) return null;
    const holdings = await ctx.loaders.holdingsByClient.load(client.id);
    return this.targets.plan(holdings, targets);
  }
}
