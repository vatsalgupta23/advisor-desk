import { createHmac } from 'crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SignInAttempt } from './sign-in-attempt.entity';

export const WINDOW_MS = 15 * 60_000;
export const MAX_ATTEMPTS = 10;
/** On average one reserve() in this many also deletes rows older than a day. */
const CLEANUP_ONE_IN = 100;

const WINDOW_INTERVAL = `${WINDOW_MS / 1000} seconds`;

/**
 * Per-account sign-in limit: at most MAX_ATTEMPTS sign-in attempts per email in a WINDOW_MS window
 * (a successful sign-in clears the count). Lives in Postgres, so it is shared by every API instance,
 * and the counter update is a single atomic statement, so parallel attempts cannot overshoot.
 */
@Injectable()
export class SignInLimiter {
  private readonly secret: string;

  constructor(
    @InjectRepository(SignInAttempt) private readonly attempts: Repository<SignInAttempt>,
    config: ConfigService,
  ) {
    this.secret = config.getOrThrow<string>('SESSION_SECRET');
  }

  /** Counts one attempt for this (already normalised) email; false means the account is locked. */
  async reserve(email: string): Promise<boolean> {
    if (Math.floor(Math.random() * CLEANUP_ONE_IN) === 0) {
      await this.attempts.query(`DELETE FROM sign_in_attempt WHERE "windowStart" < now() - interval '1 day'`);
    }
    const rows: { attempts: number }[] = await this.attempts.query(
      `INSERT INTO sign_in_attempt ("emailKey", attempts, "windowStart") VALUES ($1, 1, now())
       ON CONFLICT ("emailKey") DO UPDATE SET
         attempts      = CASE WHEN sign_in_attempt."windowStart" <= now() - $2::interval THEN 1 ELSE sign_in_attempt.attempts + 1 END,
         "windowStart" = CASE WHEN sign_in_attempt."windowStart" <= now() - $2::interval THEN now() ELSE sign_in_attempt."windowStart" END
       RETURNING attempts`,
      [this.key(email), WINDOW_INTERVAL],
    );
    return rows[0].attempts <= MAX_ATTEMPTS;
  }

  /** Forgets this email's attempts (after a successful sign-in). */
  async clear(email: string): Promise<void> {
    await this.attempts.delete({ emailKey: this.key(email) });
  }

  private key(email: string): string {
    return createHmac('sha256', this.secret).update(email).digest('hex');
  }
}
