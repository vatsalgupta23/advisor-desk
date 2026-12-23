/**
 * Last step of the Vercel build (see "build:vercel"). Applies pending migrations to the production database
 * and creates the demo account the first time DEMO_MODE is on. Does nothing for any other build, so a preview
 * or local build can never change the production schema.
 */
import 'reflect-metadata';
import { AppDataSource } from './data-source';
import { DEMO_ADVISOR_EMAIL } from './auth/auth.service';
import { Advisor } from './auth/advisor.entity';
import { seedDemoData } from './demo/demo-data';

async function main(): Promise<void> {
  if (process.env.VERCEL_ENV !== 'production') {
    console.log('Not a production build: migrations skipped.');
    return;
  }

  // Schema changes go over Neon's direct connection; the pooled one is for the running app. Databases without
  // a separate direct address use DATABASE_URL.
  const direct = process.env.DATABASE_URL_UNPOOLED?.trim();
  if (direct) AppDataSource.setOptions({ url: direct });

  await AppDataSource.initialize();
  try {
    const applied = await AppDataSource.runMigrations();
    console.log(`Migrations applied: ${applied.length}`);
    if (process.env.DEMO_MODE?.trim().toLowerCase() === 'true') {
      const exists = await AppDataSource.getRepository(Advisor).existsBy({ email: DEMO_ADVISOR_EMAIL });
      if (!exists) {
        await seedDemoData(AppDataSource.manager);
        console.log('Demo account created.');
      }
    }
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
