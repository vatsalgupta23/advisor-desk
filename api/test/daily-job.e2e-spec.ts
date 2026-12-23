import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';

// Before AppModule loads: a live price key in a local .env would make snapshots depend on the network.
process.env.FMP_API_KEY = '';

import { dailyJobToken } from '../src/jobs/job-token';
import { createTestApp, resetDatabase } from './setup';

const SECRET = 'e2e-only-session-secret-for-the-daily-job';

describe('daily job (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  const run = (authorization?: string) => {
    const req = request(app.getHttpServer()).post('/internal/daily-job');
    return authorization === undefined ? req : req.set('Authorization', authorization);
  };
  const names = async (): Promise<string[]> =>
    (await ds.query(`SELECT "name" FROM "client"`)).map((c: { name: string }) => c.name);

  beforeAll(async () => {
    ({ app } = await createTestApp({ DB_POOL_MAX: '2', DEMO_MODE: 'true', SESSION_SECRET: SECRET }));
    ds = app.get(DataSource);
    await resetDatabase();
  });
  afterAll(async () => app?.close());

  it('refuses callers without the job token and does nothing', async () => {
    await run().expect(401);
    await run('Bearer wrong').expect(401);
    await run(`Bearer ${dailyJobToken('another secret')}`).expect(401);
    await run(`Bearer ${SECRET}`).expect(401);
    expect(await names()).toEqual([]);
  });

  it('puts the demo account back and records one snapshot per client, however often it runs', async () => {
    const auth = `Bearer ${dailyJobToken(SECRET)}`;
    expect((await run(auth).expect(200)).body).toEqual({ snapshots: 4, demoReset: true, skipped: false });
    await ds.query(`UPDATE "client" SET "name" = 'Vandalised'`);
    expect((await run(auth).expect(200)).body).toEqual({ snapshots: 4, demoReset: true, skipped: false });
    expect(await names()).toHaveLength(4);
    expect(await names()).not.toContain('Vandalised');
  });

  it('survives overlapping runs', async () => {
    const auth = `Bearer ${dailyJobToken(SECRET)}`;
    // Once with the demo account in place and once creating it from nothing.
    for (const empty of [false, true]) {
      if (empty) await resetDatabase();
      const results = await Promise.all([run(auth), run(auth), run(auth), run(auth)]);
      expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
      expect(results.some((r) => !r.body.skipped && r.body.snapshots === 4)).toBe(true);
      expect(await names()).toHaveLength(4);
    }
  });

  it('leaves the demo account alone when demo mode is off', async () => {
    const { app: plain } = await createTestApp({ DEMO_MODE: 'false', SESSION_SECRET: SECRET });
    try {
      await ds.query(`UPDATE "client" SET "name" = 'Kept'`);
      const res = await request(plain.getHttpServer())
        .post('/internal/daily-job')
        .set('Authorization', `Bearer ${dailyJobToken(SECRET)}`)
        .expect(200);
      expect(res.body).toEqual({ snapshots: 4, demoReset: false, skipped: false });
      expect(new Set(await names())).toEqual(new Set(['Kept']));
    } finally {
      await plain.close();
    }
  });
});
