import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, QueryFailedError, Repository } from 'typeorm';
import { Advisor } from './advisor.entity';
import { Session } from './session.entity';
import { AuthPayload } from './auth.models';
import { SignInInput } from './dto/sign-in.input';
import { SignUpInput } from './dto/sign-up.input';
import { hashPassword, verifyPassword } from './password';
import { createSessionToken, readSessionToken } from './session-token';

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEMO_ADVISOR_EMAIL = 'demo@advisor-desk.app';
export const BAD_CREDENTIALS_MESSAGE = 'Email or password is incorrect.';
/** A cookie value is ~87 characters; anything far longer is not worth parsing. */
const MAX_TOKEN_LENGTH = 512;

const normaliseEmail = (email: string): string => email.trim().toLowerCase();

const isUniqueViolation = (err: unknown): boolean =>
  err instanceof QueryFailedError && (err.driverError as { code?: string } | undefined)?.code === '23505';

@Injectable()
export class AuthService {
  private readonly secret: string;
  readonly demoEnabled: boolean;

  constructor(
    @InjectRepository(Advisor) private readonly advisors: Repository<Advisor>,
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
    config: ConfigService,
  ) {
    this.secret = config.getOrThrow<string>('SESSION_SECRET');
    this.demoEnabled = config.get<boolean>('DEMO_MODE') === true;
  }

  async signUp(input: SignUpInput): Promise<AuthPayload> {
    const email = normaliseEmail(input.email);
    if (await this.advisors.existsBy({ email })) throw this.emailTaken();
    const passwordHash = await hashPassword(input.password);
    let advisor: Advisor;
    try {
      advisor = await this.advisors.save(this.advisors.create({ email, name: input.name, passwordHash }));
    } catch (err) {
      // Two sign-ups for the same email at once: the unique index decides, the loser gets CONFLICT.
      if (isUniqueViolation(err)) throw this.emailTaken();
      throw err;
    }
    return this.startSession(advisor);
  }

  async signIn(input: SignInInput): Promise<AuthPayload> {
    const advisor = await this.advisors.findOneBy({ email: normaliseEmail(input.email) });
    // Always run scrypt (a dummy hash for unknown emails or password-less accounts) so the
    // response time does not reveal which emails have accounts.
    const ok = await verifyPassword(input.password, advisor?.passwordHash ?? null);
    if (!advisor || !ok) throw new UnauthorizedException(BAD_CREDENTIALS_MESSAGE);
    return this.startSession(advisor);
  }

  async demoSignIn(): Promise<AuthPayload> {
    if (!this.demoEnabled) throw new NotFoundException('Not found.');
    const advisor = await this.advisors.findOneBy({ email: DEMO_ADVISOR_EMAIL });
    if (!advisor) throw new NotFoundException('Not found.');
    return this.startSession(advisor);
  }

  /** Deletes exactly one session row (the caller's own). */
  async signOut(sessionId: string, advisorId: string): Promise<boolean> {
    await this.sessions.delete({ id: sessionId, advisorId });
    return true;
  }

  /** The advisor for a cookie value, or null if it is forged, unknown or expired. */
  async resolve(cookieValue: string): Promise<Advisor | null> {
    return (await this.resolveSession(cookieValue))?.advisor ?? null;
  }

  /** Like resolve(), but returns the session row (with its advisor) so sign-out can delete it. */
  async resolveSession(cookieValue: string): Promise<Session | null> {
    if (typeof cookieValue !== 'string' || cookieValue.length > MAX_TOKEN_LENGTH) return null;
    const parsed = readSessionToken(cookieValue, this.secret);
    if (!parsed) return null;
    const session = await this.sessions.findOne({
      where: { tokenHash: parsed.tokenHash },
      relations: { advisor: true },
      // Never carry the password hash around on the request context.
      select: { id: true, advisorId: true, expiresAt: true, advisor: { id: true, email: true, name: true, createdAt: true } },
    });
    if (!session) return null;
    if (session.expiresAt.getTime() <= Date.now()) {
      await this.sessions.delete({ id: session.id });
      return null;
    }
    return session;
  }

  private async startSession(advisor: Advisor): Promise<AuthPayload> {
    const now = Date.now();
    // Housekeeping: drop this advisor's expired sessions so the table does not grow forever.
    await this.sessions.delete({ advisorId: advisor.id, expiresAt: LessThan(new Date(now)) });
    const { cookieValue, tokenHash } = createSessionToken(this.secret);
    const expiresAt = new Date(now + SESSION_TTL_MS);
    await this.sessions.insert({ tokenHash, advisorId: advisor.id, expiresAt });
    return { token: cookieValue, advisor, expiresAt };
  }

  private emailTaken(): ConflictException {
    return new ConflictException('An account with this email already exists.');
  }
}
