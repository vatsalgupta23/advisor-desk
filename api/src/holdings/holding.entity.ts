import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
import { Column, Entity, Index, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Client } from '../clients/client.entity';
import { numericTransformer } from '../common/numeric.transformer';

/** One position in a client's portfolio, e.g. "120 shares of AAPL bought at $150". */
@ObjectType()
@Entity()
@Index(['clientId', 'ticker'], { unique: true }) // one row per ticker per client
export class Holding {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column({ length: 10 })
  ticker: string;

  @Field(() => Float)
  @Column('numeric', { precision: 18, scale: 4, transformer: numericTransformer })
  shares: number;

  /** Average price paid per share. */
  @Field(() => Float)
  @Column('numeric', { precision: 18, scale: 4, transformer: numericTransformer })
  costBasisPerShare: number;

  @Column()
  clientId: string;

  @ManyToOne(() => Client, (c) => c.holdings, { onDelete: 'CASCADE' })
  client: Client;
}
