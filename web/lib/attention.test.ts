import { describe, expect, it } from 'vitest';
import { attentionItems } from './attention';
import type { ClientListItem } from './queries';

const client = (over: Partial<ClientListItem> = {}): ClientListItem => ({
  id: 'c1',
  name: 'Ada',
  type: 'INDIVIDUAL',
  portfolio: { totalMarketValue: 1000, unrealizedGainPct: 0, largestStock: null },
  founderProfile: null,
  rebalance: null,
  overdueTasks: [],
  ...over,
});

describe('attentionItems drift rule', () => {
  it('warns at 5 points or more, rounded to a whole number', () => {
    const items = attentionItems([client({ rebalance: { maxDriftPct: 5.4 } })]);
    expect(items).toEqual([
      { clientId: 'c1', clientName: 'Ada', level: 'WARNING', message: 'Portfolio is 5 points away from its target allocation.' },
    ]);
    expect(attentionItems([client({ rebalance: { maxDriftPct: 12.6 } })])[0].message).toBe('Portfolio is 13 points away from its target allocation.');
  });

  it('stays quiet below 5 points or with no target', () => {
    expect(attentionItems([client({ rebalance: { maxDriftPct: 4.99 } })])).toEqual([]);
    expect(attentionItems([client()])).toEqual([]);
  });

  it('keeps severity order', () => {
    const founder = client({
      id: 'c2',
      name: 'Bo',
      founderProfile: { metrics: { vestedValue: 0, alerts: [{ level: 'CRITICAL', message: 'x' }] } },
    });
    const items = attentionItems([client({ rebalance: { maxDriftPct: 9 } }), founder]);
    expect(items.map((i) => i.level)).toEqual(['CRITICAL', 'WARNING']);
  });
});

describe('attentionItems overdue follow-ups', () => {
  it('warns with the earliest overdue date and title', () => {
    const items = attentionItems([
      client({ overdueTasks: [{ title: 'Send 83(b) copy', dueDate: '2026-12-01' }] }),
    ]);
    expect(items).toEqual([
      { clientId: 'c1', clientName: 'Ada', level: 'WARNING', message: 'Follow-up overdue since Dec 1, 2026: Send 83(b) copy' },
    ]);
  });

  it('uses the earliest task even if listed later, and counts the rest', () => {
    const items = attentionItems([
      client({
        overdueTasks: [
          { title: 'Second', dueDate: '2026-12-10' },
          { title: 'First', dueDate: '2026-12-02' },
          { title: 'Third', dueDate: '2026-12-15' },
        ],
      }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].message).toBe('Follow-up overdue since Dec 2, 2026: First (+2 more)');
  });

  it('stays quiet with no overdue tasks and sorts with other warnings by severity', () => {
    expect(attentionItems([client()])).toEqual([]);
    const founder = client({
      id: 'c2',
      name: 'Bo',
      founderProfile: { metrics: { vestedValue: 0, alerts: [{ level: 'CRITICAL', message: 'x' }] } },
    });
    const items = attentionItems([client({ overdueTasks: [{ title: 'T', dueDate: '2026-01-02' }] }), founder]);
    expect(items.map((i) => i.level)).toEqual(['CRITICAL', 'WARNING']);
  });
});
