import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VALIDATED_ENV_PROPNAME } from '@nestjs/config/dist/config.constants';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { validateEnv } from '../src/config/env';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface GqlResult {
  data?: any;
  errors?: any[];
}
export type Gql = (
  query: string,
  variables?: object,
  token?: string,
  headers?: Record<string, string>,
) => Promise<GqlResult>;

const openDataSources = new Set<DataSource>();

/**
 * Boots a fresh Nest app (own DB pool, own in-memory throttler storage) with `env` merged over
 * process.env. ConfigService is replaced so overrides apply even though AppModule was already
 * imported. Call `app.close()` in afterAll.
 */
export async function createTestApp(
  env: Partial<Record<string, string>> = {},
): Promise<{ app: INestApplication; gql: Gql }> {
  const validated = validateEnv({ ...process.env, NODE_ENV: 'test', SNAPSHOT_SCHEDULER: 'false', ...env });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService({ [VALIDATED_ENV_PROPNAME]: validated }))
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureApp(app);
  await app.init();

  const dataSource = app.get(DataSource);
  openDataSources.add(dataSource);
  const close = app.close.bind(app);
  app.close = async () => {
    openDataSources.delete(dataSource);
    await close();
  };

  const gql: Gql = async (query, variables, token, headers = {}) => {
    let req = request(app.getHttpServer()).post('/graphql').set('Content-Type', 'application/json');
    if (token !== undefined) req = req.set('Authorization', `Bearer ${token}`);
    for (const [k, v] of Object.entries(headers)) req = req.set(k, v);
    const res = await req.send({ query, variables });
    return res.body as GqlResult;
  };

  return { app, gql };
}

/** Empties every table. Needs at least one app from createTestApp() to be open. */
export async function resetDatabase(): Promise<void> {
  const [dataSource] = openDataSources;
  if (!dataSource) throw new Error('resetDatabase() needs an app from createTestApp()');
  await dataSource.query('TRUNCATE "advisor", "session", "client", "holding", "founder_profile", "sign_in_attempt", "portfolio_snapshot", "target_allocation", "client_note", "client_task" CASCADE');
}
