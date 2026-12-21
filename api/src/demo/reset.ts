/**
 * Resets the demo advisor's data (clients, holdings, founder profiles, sessions).
 * Run with: npm run demo:reset. In production it only runs when DEMO_MODE=true.
 */
import 'reflect-metadata';
import { AppDataSource } from '../data-source';
import { seedDemoData } from './demo-data';

async function reset() {
  if (process.env.NODE_ENV === 'production' && process.env.DEMO_MODE !== 'true') {
    console.error('Refusing to reset the demo: NODE_ENV=production and DEMO_MODE is not "true".');
    process.exit(1);
  }

  await AppDataSource.initialize();
  try {
    await seedDemoData(AppDataSource.manager);
    console.log('Demo data reset (4 clients; demo sessions cleared).');
  } finally {
    await AppDataSource.destroy();
  }
}

reset().catch((err) => {
  console.error(err);
  process.exit(1);
});
