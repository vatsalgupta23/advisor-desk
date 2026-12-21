import { Field, Float, ID, InputType } from '@nestjs/graphql';
import { IsPositive, Max, IsUUID } from 'class-validator';

/** Validated by the global ValidationPipe before the resolver runs. Same limits as AddHoldingInput. */
@InputType()
export class UpdateHoldingInput {
  @Field(() => ID)
  @IsUUID()
  id: string;

  @Field(() => Float)
  @IsPositive()
  @Max(1e12)
  shares: number;

  @Field(() => Float)
  @IsPositive()
  @Max(1e12)
  costBasisPerShare: number;
}
