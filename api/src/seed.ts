/**
 * Fills the database with demo clients: two regular investors and two student founders.
 * Run with: npm run seed   (safe to re-run; it wipes and re-creates the demo data)
 */
import 'reflect-metadata';
import { Client, ClientType } from './clients/client.entity';
import { Holding } from './holdings/holding.entity';
import { FounderProfile } from './founders/founder-profile.entity';
import { AppDataSource } from './data-source';

/** A date N months before today, as YYYY-MM-DD, so the demo always looks current. */
function monthsAgo(n: number, dayOffset = 0): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - n);
  d.setUTCDate(d.getUTCDate() - dayOffset);
  return d.toISOString().slice(0, 10);
}

async function seed() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED_IN_PRODUCTION !== 'true') {
    console.error(
      'Refusing to seed: this script truncates all tables and NODE_ENV=production. ' +
        'Set ALLOW_SEED_IN_PRODUCTION=true only if you really mean to wipe this database.',
    );
    process.exit(1);
  }

  const db = AppDataSource;
  await db.initialize();

  await db.query('TRUNCATE "founder_profile", "holding", "client" CASCADE');

  const clients = db.getRepository(Client);
  const holdings = db.getRepository(Holding);
  const founders = db.getRepository(FounderProfile);

  const add = async (
    name: string,
    email: string,
    type: ClientType,
    positions: [ticker: string, shares: number, cost: number][],
  ) => {
    const client = await clients.save(clients.create({ name, email, type }));
    await holdings.save(
      positions.map(([ticker, shares, costBasisPerShare]) =>
        holdings.create({ clientId: client.id, ticker, shares, costBasisPerShare }),
      ),
    );
    return client;
  };

  await add('Margaret Chen', 'margaret.chen@example.com', ClientType.INDIVIDUAL, [
    ['VTI', 420, 210.0], ['VXUS', 600, 58.2], ['BND', 900, 74.1], ['AAPL', 150, 142.0], ['JPM', 80, 160.5],
  ]);

  await add('David Okafor', 'david.okafor@example.com', ClientType.INDIVIDUAL, [
    ['NVDA', 700, 41.0], ['MSFT', 60, 300.0], ['SPY', 40, 450.0],
  ]);

  const priya = await add('Priya Raman', 'priya@soilsense.example.com', ClientType.FOUNDER, [
    ['VTI', 25, 260.0], ['BND', 30, 73.0],
  ]);
  await founders.save(founders.create({
    clientId: priya.id,
    companyName: 'SoilSense (student startup)',
    totalShares: 4_000_000,
    fairValuePerShare: 0.12,
    vestingStartDate: monthsAgo(18),
    cliffMonths: 12,
    vestingMonths: 48,
    filed83b: true,
    companyCash: 140_000,
    monthlyBurn: 28_000, // 5 months of runway -> warning
  }));

  const marcus = await add('Marcus Bell', 'marcus@courtside.example.com', ClientType.FOUNDER, []);
  await founders.save(founders.create({
    clientId: marcus.id,
    companyName: 'Courtside Labs',
    totalShares: 2_500_000,
    fairValuePerShare: 0.02,
    vestingStartDate: monthsAgo(0, 9), // incorporated 9 days ago
    cliffMonths: 12,
    vestingMonths: 48,
    filed83b: false, // 83(b) window still open -> critical alert
    companyCash: 50_000,
    monthlyBurn: 0,
  }));

  console.log('Seeded 4 clients (2 individuals, 2 founders).');
  await db.destroy();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
