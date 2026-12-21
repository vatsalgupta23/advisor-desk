import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';
import type { Advisor } from '../auth/advisor.entity';
import { CurrentAdvisor } from '../auth/current-advisor.decorator';
import { SetTargetAllocationInput } from './dto/set-target-allocation.input';
import { TargetAllocation } from './target-allocation.entity';
import { TargetsService } from './targets.service';

@Resolver(() => TargetAllocation)
export class TargetsResolver {
  constructor(private readonly targets: TargetsService) {}

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => [TargetAllocation])
  setTargetAllocation(
    @CurrentAdvisor() advisor: Advisor,
    @Args('input') input: SetTargetAllocationInput,
  ): Promise<TargetAllocation[]> {
    return this.targets.replace(advisor.id, input);
  }
}
