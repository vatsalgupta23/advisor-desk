import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
import { Column, Entity, Index, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Client } from '../clients/client.entity';
import { numericTransformer } from '../common/numeric.transformer';

/** One line of a client's target allocation: this ticker should be this share of the portfolio. */
@ObjectType()
@Entity()
@Index(['clientId', 'ticker'], { unique: true })
export class TargetAllocation {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  clientId: string;

  @ManyToOne(() => Client, { onDelete: 'CASCADE', nullable: false })
  client?: Client;

  /** Stored upper-case. */
  @Field()
  @Column({ length: 10 })
  ticker: string;

  /** Percent of the portfolio, 0-100, two decimals. */
  @Field(() => Float)
  @Column('numeric', { precision: 5, scale: 2, transformer: numericTransformer })
  targetPct: number;
}
