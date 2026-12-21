import 'reflect-metadata';
import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { Client } from './clients/client.entity';
import { Holding } from './holdings/holding.entity';
import { FounderProfile } from './founders/founder-profile.entity';
import { Advisor } from './auth/advisor.entity';
import { Session } from './auth/session.entity';
import { SignInAttempt } from './auth/sign-in-attempt.entity';
import { PortfolioSnapshot } from './snapshots/portfolio-snapshot.entity';
import { TargetAllocation } from './targets/target-allocation.entity';
import { ClientNote } from './notes/client-note.entity';
import { ClientTask } from './notes/client-task.entity';
import { validateEnv } from './config/env';

config();

/** Standalone DataSource used by the TypeORM CLI (migrations) and the seed script. */
export const AppDataSource = new DataSource({
  type: 'postgres',
  url: validateEnv(process.env).DATABASE_URL,
  entities: [Client, Holding, FounderProfile, Advisor, Session, SignInAttempt, PortfolioSnapshot, TargetAllocation, ClientNote, ClientTask],
  migrations: [__dirname + '/migrations/*.{ts,js}'],
  synchronize: false,
});
