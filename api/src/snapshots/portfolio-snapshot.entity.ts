import { Column, CreateDateColumn, Entity, Index, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Client } from '../clients/client.entity';
import { numericTransformer } from '../common/numeric.transformer';

/** One client's portfolio totals on one calendar day (UTC). Written by the daily snapshot job. */
@Entity()
@Index(['clientId', 'date'], { unique: true }) // one row per client per day
export class PortfolioSnapshot {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  clientId: string;

  @ManyToOne(() => Client, { onDelete: 'CASCADE', nullable: false })
  client?: Client;

  /** YYYY-MM-DD (UTC). Postgres `date` comes back from `pg` as this string. */
  @Column('date')
  date: string;

  @Column('numeric', { precision: 18, scale: 2, transformer: numericTransformer })
  marketValue: number;

  @Column('numeric', { precision: 18, scale: 2, transformer: numericTransformer })
  costBasis: number;

  @CreateDateColumn()
  createdAt: Date;
}
