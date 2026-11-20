import { Field, Float, ID, InputType } from '@nestjs/graphql';
import { IsPositive, IsUUID, Matches } from 'class-validator';

/** Validated by the global ValidationPipe before the resolver runs. */
@InputType()
export class AddHoldingInput {
  @Field(() => ID)
  @IsUUID()
  clientId: string;

  @Field()
  @Matches(/^[A-Za-z.]{1,10}$/, { message: 'ticker must be 1-10 letters, e.g. AAPL or BRK.B' })
  ticker: string;

  @Field(() => Float)
  @IsPositive()
  shares: number;

  @Field(() => Float)
  @IsPositive()
  costBasisPerShare: number;
}
