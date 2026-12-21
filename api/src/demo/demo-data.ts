import type { EntityManager } from 'typeorm';
import { Advisor } from '../auth/advisor.entity';
import { Session } from '../auth/session.entity';
import { DEMO_ADVISOR_EMAIL } from '../auth/auth.service';
import { Client, ClientType } from '../clients/client.entity';
import { Holding } from '../holdings/holding.entity';
import { FounderProfile } from '../founders/founder-profile.entity';
import { ClientNote } from '../notes/client-note.entity';
import { ClientTask } from '../notes/client-task.entity';
import { PortfolioSnapshot } from '../snapshots/portfolio-snapshot.entity';
import { demoPrice } from '../pricing/price.service';
import { generateValueHistory, hashSeed } from './value-history';

/** A date N months before today, as YYYY-MM-DD, so the demo always looks current. */
function monthsAgo(n: number, dayOffset = 0): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - n);
  d.setUTCDate(d.getUTCDate() - dayOffset);
  return d.toISOString().slice(0, 10);
}

/** A date `n` days from today (negative = past), as YYYY-MM-DD in UTC. */
function daysFromToday(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Re-creates the demo advisor's data: two regular investors and two student founders.
 * Touches only the demo advisor's own rows (its sessions and clients, which cascade to holdings
 * and founder profiles); other advisors are never affected. The demo advisor never has a password.
 * Pass a transaction manager to run inside an existing transaction; otherwise it opens its own.
 */
export async function seedDemoData(manager: EntityManager): Promise<Advisor> {
  const run = async (m: EntityManager): Promise<Advisor> => {
    const advisors = m.getRepository(Advisor);
    let advisor = await advisors.findOneBy({ email: DEMO_ADVISOR_EMAIL });
    if (!advisor) {
      advisor = await advisors.save(advisors.create({ email: DEMO_ADVISOR_EMAIL, name: 'Demo Advisor', passwordHash: null }));
    } else if (advisor.passwordHash !== null || advisor.name !== 'Demo Advisor') {
      advisor.passwordHash = null;
      advisor.name = 'Demo Advisor';
      advisor = await advisors.save(advisor);
    }
    const advisorId = advisor.id;

    await m.getRepository(Session).delete({ advisorId });
    await m.getRepository(Client).delete({ advisorId });

    const clients = m.getRepository(Client);
    const holdings = m.getRepository(Holding);
    const founders = m.getRepository(FounderProfile);
    const snapshots = m.getRepository(PortfolioSnapshot);
    const today = new Date().toISOString().slice(0, 10);

    const add = async (
      name: string,
      email: string,
      type: ClientType,
      positions: [ticker: string, shares: number, cost: number][],
    ) => {
      const client = await clients.save(clients.create({ advisorId, name, email, type }));
      await holdings.save(
        positions.map(([ticker, shares, costBasisPerShare]) =>
          holdings.create({ clientId: client.id, ticker, shares, costBasisPerShare }),
        ),
      );
      // A year of history ending at today's value (at demo prices), so the value chart has shape.
      const marketValue = positions.reduce((sum, [ticker, shares]) => sum + shares * demoPrice(ticker), 0);
      const costBasis = positions.reduce((sum, [, shares, cost]) => sum + shares * cost, 0);
      const history = generateValueHistory({ seed: hashSeed(email), today, days: 365, endMarketValue: marketValue, costBasis });
      await snapshots.insert(history.map((p) => ({ clientId: client.id, ...p })));
      return client;
    };

    const margaret = await add('Margaret Chen', 'margaret.chen@example.com', ClientType.INDIVIDUAL, [
      ['VTI', 420, 210.0], ['VXUS', 600, 58.2], ['BND', 900, 74.1], ['AAPL', 150, 142.0], ['JPM', 80, 160.5],
    ]);

    const david = await add('David Okafor', 'david.okafor@example.com', ClientType.INDIVIDUAL, [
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

    const notes = m.getRepository(ClientNote);
    const tasks = m.getRepository(ClientTask);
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

    await notes.save([
      notes.create({ clientId: margaret.id, body: 'Wants to start a college fund for her granddaughter. Asked about 529 plans.' }),
      notes.create({ clientId: david.id, body: 'Most of his portfolio is NVDA. Said he is fine with that for now; revisit next quarter.' }),
      notes.create({ clientId: priya.id, body: 'Not sure yet whether to exercise early. Will send the option agreement.' }),
    ]);
    await tasks.save([
      tasks.create({ clientId: david.id, title: 'Send the quarterly statement', dueDate: daysFromToday(-4), doneAt: null }),
      tasks.create({ clientId: margaret.id, title: 'Review the 529 options', dueDate: daysFromToday(7), doneAt: null }),
      tasks.create({ clientId: priya.id, title: 'Collect the option agreement', dueDate: daysFromToday(-10), doneAt: new Date() }),
    ]);

    return advisor;
  };
  return manager.queryRunner?.isTransactionActive ? run(manager) : manager.transaction(run);
}
