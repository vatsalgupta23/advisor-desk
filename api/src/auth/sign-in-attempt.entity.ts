import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

/**
 * Failed-and-pending sign-in attempts per account, for the per-account limit (see SignInLimiter).
 * Keyed by HMAC-SHA256(SESSION_SECRET, normalised email) in hex, so raw emails are never stored
 * and unknown emails are tracked exactly like real ones.
 */
@Entity()
export class SignInAttempt {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  emailKey: string;

  @Column({ type: 'int' })
  attempts: number;

  // Indexed for the periodic cleanup of old rows.
  @Index()
  @Column({ type: 'timestamptz' })
  windowStart: Date;
}
