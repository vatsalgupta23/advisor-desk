/**
 * Fills the database with the demo advisor's four clients (two regular investors, two student
 * founders). Run with: npm run seed   (safe to re-run; it re-creates only the demo advisor's data
 * and leaves every other advisor untouched).
 */
import 'reflect-metadata';
import { AppDataSource } from './data-source';
import { seedDemoData } from './demo/demo-data';

async function seed() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED_IN_PRODUCTION !== 'true') {
    console.error(
      'Refusing to seed: NODE_ENV=production. ' +
        'Set ALLOW_SEED_IN_PRODUCTION=true only if you really mean to reset the demo data in this database.',
    );
    process.exit(1);
  }

  await AppDataSource.initialize();
  try {
    await seedDemoData(AppDataSource.manager);
    console.log('Seeded 4 demo clients (2 individuals, 2 founders).');
  } finally {
    await AppDataSource.destroy();
  }
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
