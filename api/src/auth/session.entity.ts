import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Advisor } from './advisor.entity';

/** Only sha256(token) is stored; the raw token lives only in the user's cookie. */
@Entity()
export class Session {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  tokenHash: string;

  // Indexed for per-advisor cleanup and for the FK's ON DELETE CASCADE.
  @Index()
  @Column('uuid')
  advisorId: string;

  @ManyToOne(() => Advisor, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'advisorId' })
  advisor: Advisor;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @CreateDateColumn()
  createdAt: Date;
}
