import { Field, Float, InputType, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { IsBoolean, IsDateString, IsInt, IsPositive, IsUUID, Min, MinLength } from 'class-validator';

export enum AlertLevel {
  INFO = 'INFO',
  WARNING = 'WARNING',
  CRITICAL = 'CRITICAL',
}
registerEnumType(AlertLevel, { name: 'AlertLevel' });

@ObjectType()
export class FounderAlert {
  @Field(() => AlertLevel)
  level: AlertLevel;

  @Field()
  message: string;
}

@ObjectType({ description: 'Computed from a FounderProfile as of a date' })
export class FounderMetrics {
  @Field(() => Int) vestedShares: number;
  @Field(() => Int) unvestedShares: number;
  @Field(() => Float) vestedPct: number;
  @Field(() => Float) vestedValue: number;
  @Field(() => Float) unvestedValue: number;
  @Field() cliffDate: string;
  @Field() fullyVestedDate: string;
  @Field(() => Float, { nullable: true, description: 'Months of cash left; null if not burning cash' })
  runwayMonths: number | null;
  @Field(() => Float) companyConcentrationPct: number;
  @Field(() => [FounderAlert]) alerts: FounderAlert[];
}

@InputType()
export class UpsertFounderProfileInput {
  @Field() @IsUUID() clientId: string;
  @Field() @MinLength(1) companyName: string;
  @Field(() => Int) @IsInt() @IsPositive() totalShares: number;
  @Field(() => Float) @IsPositive() fairValuePerShare: number;
  @Field() @IsDateString() vestingStartDate: string;
  @Field(() => Int, { defaultValue: 12 }) @IsInt() @Min(0) cliffMonths: number;
  @Field(() => Int, { defaultValue: 48 }) @IsInt() @IsPositive() vestingMonths: number;
  @Field({ defaultValue: false }) @IsBoolean() filed83b: boolean;
  @Field(() => Float) @Min(0) companyCash: number;
  @Field(() => Float) @Min(0) monthlyBurn: number;
}
