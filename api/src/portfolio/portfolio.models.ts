import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
import { PriceSource } from '../pricing/price.service';

/** GraphQL output types for computed portfolio data (not stored in the database). */

@ObjectType()
export class Position {
  @Field(() => ID)
  holdingId: string;

  @Field()
  ticker: string;

  @Field(() => Float)
  shares: number;

  @Field(() => Float)
  costBasisPerShare: number;

  @Field(() => Float)
  price: number;

  @Field(() => PriceSource)
  priceSource: PriceSource;

  @Field(() => Float)
  marketValue: number;

  @Field(() => Float)
  costBasis: number;

  @Field(() => Float)
  unrealizedGain: number;

  @Field(() => Float)
  unrealizedGainPct: number;

  @Field(() => Float, { description: 'Share of the total portfolio value, 0-100' })
  weightPct: number;
}

@ObjectType({ description: 'A single-company position (funds excluded)' })
export class StockWeight {
  @Field()
  ticker: string;

  @Field(() => Float)
  weightPct: number;
}

@ObjectType()
export class PortfolioSummary {
  @Field(() => Float)
  totalMarketValue: number;

  @Field(() => Float)
  totalCostBasis: number;

  @Field(() => Float)
  unrealizedGain: number;

  @Field(() => Float)
  unrealizedGainPct: number;

  @Field(() => Float)
  largestPositionPct: number;

  @Field(() => StockWeight, { nullable: true, description: 'Largest single-company position; use for concentration checks' })
  largestStock: StockWeight | null;

  @Field(() => [Position])
  positions: Position[];

  @Field({ description: 'True if any price is stale or demo data, so the UI can warn the advisor' })
  hasUnreliablePrices: boolean;
}
