import { join } from 'path';
import { Module } from '@nestjs/common';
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
        migrationsRun: true,
        // Set DB_LOGGING=true in .env to print every SQL query (handy for seeing DataLoader batching).
        logging: config.get<boolean>('DB_LOGGING') === true,
      }),
    }),

    // Code-first GraphQL: the schema is generated from the TypeScript decorators.
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [HoldingsModule],
      inject: [HoldingsService],
      useFactory: (holdingsService: HoldingsService) => ({
        autoSchemaFile: join(process.cwd(), 'schema.gql'), // written to disk so you can read it
        sortSchema: true,
        playground: false,
        graphiql: true, // in-browser query editor at http://localhost:4000/graphql
        includeStacktraceInErrorResponses: false,
        formatError: formatGraphQLError,
        // A fresh context per request: new DataLoaders, so batching/caching never leaks between users.
        context: (): GqlContext => ({
          loaders: { holdingsByClient: holdingsService.createLoader() },
        }),
      }),
    }),

    ClientsModule,
    FoundersModule,
  ],
})
export class AppModule {}
