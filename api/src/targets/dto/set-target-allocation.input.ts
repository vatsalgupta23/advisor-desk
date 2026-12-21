import { Field, Float, ID, InputType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  IsNumber,
  IsPositive,
  IsUUID,
  Matches,
  Max,
  ValidateNested,
  registerDecorator,
  type ValidationArguments,
} from 'class-validator';

export const MAX_TARGET_ROWS = 50;
export const TICKER_PATTERN = /^[A-Za-z.]{1,10}$/;

@InputType()
export class TargetRowInput {
  @Field()
  @Matches(TICKER_PATTERN, { message: 'ticker must be 1-10 letters, e.g. AAPL or BRK.B' })
  ticker: string;

  @Field(() => Float)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 }, { message: 'targetPct can have at most 2 decimals' })
  @IsPositive({ message: 'targetPct must be more than 0' })
  @Max(100, { message: 'targetPct cannot be more than 100' })
  targetPct: number;
}

/** Returns a plain-language problem with the whole list, or null. Row-level rules are checked per row. */
export function targetListProblem(rows: unknown): string | null {
  if (!Array.isArray(rows)) return 'Targets must be a list.';
  if (rows.length > MAX_TARGET_ROWS) return `Targets can have at most ${MAX_TARGET_ROWS} rows.`;
  const seen = new Set<string>();
  for (const row of rows) {
    const ticker = typeof row?.ticker === 'string' ? row.ticker.toUpperCase() : null;
    if (ticker === null) continue;
    if (seen.has(ticker)) return `${ticker} appears twice.`;
    seen.add(ticker);
  }
  if (rows.length === 0) return null; // an empty list clears the target
  if (rows.some((r) => typeof r?.targetPct !== 'number' || !Number.isFinite(r.targetPct))) return null; // row rules report it
  const cents = rows.reduce((sum: number, r: { targetPct: number }) => sum + Math.round(r.targetPct * 100), 0);
  if (Math.abs(cents - 10000) > 1) {
    return `Targets add up to ${(cents / 100).toFixed(2).replace(/\.?0+$/, '')}%; they must add up to 100%.`;
  }
  return null;
}

function ValidTargetList() {
  return (object: object, propertyName: string): void => {
    registerDecorator({
      name: 'validTargetList',
      target: object.constructor,
      propertyName,
      validator: {
        validate: (value: unknown) => targetListProblem(value) === null,
        defaultMessage: (args: ValidationArguments) => targetListProblem(args.value) ?? 'Targets are not valid.',
      },
    });
  };
}

@InputType()
export class SetTargetAllocationInput {
  @Field(() => ID)
  @IsUUID()
  clientId: string;

  @Field(() => [TargetRowInput])
  @ValidTargetList()
  @ValidateNested({ each: true })
  @Type(() => TargetRowInput)
  targets: TargetRowInput[];
}
