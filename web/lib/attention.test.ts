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
