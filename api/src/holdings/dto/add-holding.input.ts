import { Field, Float, ID, InputType } from '@nestjs/graphql';
import { IsPositive, Max, IsUUID, Matches } from 'class-validator';
import { MAX_COST_PER_SHARE, MAX_SHARES, TICKER_MESSAGE, TICKER_PATTERN } from '../holding-limits';

/** Validated by the global ValidationPipe before the resolver runs. */
@InputType()
export class AddHoldingInput {
  @Field(() => ID)
  @IsUUID()
  clientId: string;

  @Field()
  @Matches(TICKER_PATTERN, { message: TICKER_MESSAGE })
  ticker: string;

  @Field(() => Float)
  @IsPositive()
  @Max(MAX_SHARES)
  shares: number;

  @Field(() => Float)
  @IsPositive()
  @Max(MAX_COST_PER_SHARE)
  costBasisPerShare: number;
}
