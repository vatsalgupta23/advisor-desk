import { join } from 'path';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import depthLimit from 'graphql-depth-limit';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientsModule } from './clients/clients.module';
import { HoldingsModule } from './holdings/holdings.module';
import { HoldingsService } from './holdings/holdings.service';
import { FoundersModule } from './founders/founders.module';
import { GqlContext } from './graphql-context';
import { formatGraphQLError } from './common/format-error';
import { validateEnv } from './config/env';
import { GqlThrottlerGuard } from './common/gql-throttler.guard';
import { THROTTLE_ERROR_MESSAGE } from './common/throttle.config';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './auth/auth.guard';
import { SnapshotsModule } from './snapshots/snapshots.module';
import { TargetsModule } from './targets/targets.module';
import { TargetsService } from './targets/targets.service';
import { ImportsModule } from './imports/imports.module';
import { NotesModule } from './notes/notes.module';
import { JobsModule } from './jobs/jobs.module';
import { NotesService } from './notes/notes.service';

@Module({
  imports: [
    // Reads .env into ConfigService and fails fast on invalid/missing variables
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.get<string>('DATABASE_URL'),
        autoLoadEntities: true,
        // Schema changes are applied by migrations (src/migrations), never by auto-sync.
        synchronize: false,
        migrations: [__dirname + '/migrations/*.{ts,js}'],
        // On by default; off on Vercel, where the production build runs them (src/vercel-migrate.ts).
        migrationsRun: config.get<boolean>('RUN_MIGRATIONS_ON_START') === true,
        extra: { max: config.get<number>('DB_POOL_MAX') },
        // Set DB_LOGGING=true in .env to print every SQL query (handy for seeing DataLoader batching).
        logging: config.get<boolean>('DB_LOGGING') === true,
      }),
    }),

    // Global rate limit per client IP; mutations tighten it with @Throttle.
    // 600/min because all browser traffic arrives from the single Next.js server IP for now.
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 600 }], errorMessage: THROTTLE_ERROR_MESSAGE }),

    // Code-first GraphQL: the schema is generated from the TypeScript decorators.
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [HoldingsModule, TargetsModule, NotesModule],
      inject: [HoldingsService, TargetsService, NotesService, ConfigService],
      useFactory: (
        holdingsService: HoldingsService,
        targetsService: TargetsService,
        notesService: NotesService,
        config: ConfigService,
      ) => {
        const isProd = config.get<string>('NODE_ENV') === 'production';
        return {
          // In dev the schema is written to disk so you can read it; in production it stays in memory.
          autoSchemaFile: isProd ? true : join(process.cwd(), 'schema.gql'),
          sortSchema: true,
          playground: false,
          graphiql: !isProd, // in-browser query editor at http://localhost:4000/graphql (dev only)
          introspection: !isProd,
          validationRules: [depthLimit(8)], // reject absurdly nested queries before execution
          includeStacktraceInErrorResponses: false,
          formatError: formatGraphQLError,
          // A fresh context per request: new DataLoaders, so batching/caching never leaks between users.
          context: ({ req, res }: { req: GqlContext['req']; res: GqlContext['res'] }): GqlContext => ({
            req,
            res,
            loaders: {
              holdingsByClient: holdingsService.createLoader(),
              targetsByClient: targetsService.createLoader(),
              notesByClient: notesService.createNotesLoader(),
              tasksByClient: notesService.createTasksLoader(),
            },
          }),
        };
      },
    }),

    AuthModule,
    ClientsModule,
    FoundersModule,
    SnapshotsModule,
    TargetsModule,
    NotesModule,
    ImportsModule,
    JobsModule,
  ],
  // Order matters: AuthGuard runs first so the advisor is on the context, then the rate limiter.
  providers: [
    { provide: APP_GUARD, useExisting: AuthGuard },
    { provide: APP_GUARD, useClass: GqlThrottlerGuard },
  ],
})
export class AppModule {}
