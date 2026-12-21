import { Field, Float, ObjectType, registerEnumType } from '@nestjs/graphql';

export enum TradeAction {
  BUY = 'BUY',
  SELL = 'SELL',
  HOLD = 'HOLD',
}
registerEnumType(TradeAction, { name: 'TradeAction' });

@ObjectType()
export class RebalanceRow {
  @Field()
  ticker: string;

  @Field(() => Float, { description: 'Share of the portfolio today, 0-100' })
  currentPct: number;

  @Field(() => Float)
  targetPct: number;

  @Field(() => Float, { description: 'Current minus target, in percentage points' })
  driftPct: number;

  @Field(() => Float, { description: 'Target value minus current value; positive means buy. 0 on HOLD rows' })
  tradeValue: number;

  @Field(() => Float, { description: 'Whole shares, rounded toward zero (a full sell uses the shares held). 0 on HOLD rows' })
  tradeShares: number;

  @Field(() => TradeAction)
  action: TradeAction;
}

@ObjectType({ description: 'The trades that would bring a portfolio back to its target. Ignores taxes, fees and lots.' })
export class RebalancePlan {
  @Field(() => Float)
  totalValue: number;

  @Field(() => Float, { description: 'Largest absolute drift of any row, in percentage points' })
  maxDriftPct: number;

  @Field({ description: 'True if any price used is stale or demo data' })
  hasUnreliablePrices: boolean;

  @Field(() => [RebalanceRow], { description: 'BUY and SELL rows by size of trade, then HOLD rows by ticker' })
  rows: RebalanceRow[];
}
