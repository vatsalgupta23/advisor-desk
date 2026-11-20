import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';
import { Column, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Client } from '../clients/client.entity';
import { numericTransformer } from '../common/numeric.transformer';

/**
 * Extra data for FOUNDER clients: their stake in their own startup,
 * how it vests, and the startup's cash position.
 */
@ObjectType()
@Entity()
export class FounderProfile {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column()
  companyName: string;

  /** Total founder shares granted (vested + unvested). */
  @Field(() => Int)
  @Column('int')
  totalShares: number;

  /** Latest 409A fair market value per share (private-company valuation). */
  @Field(() => Float)
  @Column('numeric', { precision: 18, scale: 4, transformer: numericTransformer })
  fairValuePerShare: number;

  @Field()
  @Column('date')
  vestingStartDate: string; // 'YYYY-MM-DD'

  @Field(() => Int)
  @Column('int', { default: 12 })
  cliffMonths: number;

  @Field(() => Int)
  @Column('int', { default: 48 })
  vestingMonths: number;

  @Field()
  @Column({ default: false })
  filed83b: boolean;

  /** Startup's cash in the bank. */
  @Field(() => Float)
  @Column('numeric', { precision: 18, scale: 2, transformer: numericTransformer })
  companyCash: number;

  /** Startup's net cash spent per month. */
  @Field(() => Float)
  @Column('numeric', { precision: 18, scale: 2, transformer: numericTransformer })
  monthlyBurn: number;

  @Column()
  clientId: string;

  @OneToOne(() => Client, (c) => c.founderProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'clientId' })
  client: Client;
}
