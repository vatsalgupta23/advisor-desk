import { Field, Float, ObjectType } from '@nestjs/graphql';

@ObjectType({ description: "A client's portfolio totals on one calendar day (UTC)" })
export class ValuePoint {
  @Field({ description: 'Calendar date, YYYY-MM-DD (UTC)' })
  date: string;

  @Field(() => Float)
  marketValue: number;

  @Field(() => Float)
  costBasis: number;
}
