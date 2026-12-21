import { describe, expect, it } from 'vitest';
import type { ClientListItem } from '@/lib/queries';
import { DEFAULT_STATE, emptyStateMessage, filterAndSort, nextSort, parseTableState, tableStateToParams, type TableState } from '@/lib/client-table';

function c(name: string, o: { type?: 'INDIVIDUAL' | 'FOUNDER'; value?: number; gain?: number; weight?: number | null } = {}): ClientListItem {
  return {
    id: name,
    name,
    type: o.type ?? 'INDIVIDUAL',
    portfolio: {
      totalMarketValue: o.value ?? 0,
      unrealizedGainPct: o.gain ?? 0,
      largestStock: o.weight == null ? null : { ticker: 'AAA', weightPct: o.weight },
    },
    founderProfile: null,
    rebalance: null,
    overdueTasks: [],
  };
}
const st = (p: Partial<TableState>): TableState => ({ ...DEFAULT_STATE, ...p });
const names = (l: ClientListItem[]) => l.map((x) => x.name);

const data = [
  c('Bea', { type: 'FOUNDER', value: 200, gain: -5, weight: 40 }),
  c('Alma', { value: 100, gain: 10, weight: null }),
  c('Cy', { value: 300, gain: 3, weight: 10 }),
];

describe('filterAndSort', () => {
  it('handles empty input', () => expect(filterAndSort([], DEFAULT_STATE)).toEqual([]));
  it('sorts by name both ways', () => {
    expect(names(filterAndSort(data, st({ sort: 'name', dir: 'asc' })))).toEqual(['Alma', 'Bea', 'Cy']);
    expect(names(filterAndSort(data, st({ sort: 'name', dir: 'desc' })))).toEqual(['Cy', 'Bea', 'Alma']);
  });
  it('sorts by type both ways', () => {
    expect(names(filterAndSort(data, st({ sort: 'type', dir: 'asc' })))).toEqual(['Bea', 'Alma', 'Cy']);
    expect(names(filterAndSort(data, st({ sort: 'type', dir: 'desc' })))).toEqual(['Alma', 'Cy', 'Bea']);
  });
  it('sorts by value both ways', () => {
    expect(names(filterAndSort(data, st({ sort: 'value', dir: 'asc' })))).toEqual(['Alma', 'Bea', 'Cy']);
    expect(names(filterAndSort(data, st({ sort: 'value', dir: 'desc' })))).toEqual(['Cy', 'Bea', 'Alma']);
  });
  it('sorts by gain both ways', () => {
    expect(names(filterAndSort(data, st({ sort: 'gain', dir: 'asc' })))).toEqual(['Bea', 'Cy', 'Alma']);
    expect(names(filterAndSort(data, st({ sort: 'gain', dir: 'desc' })))).toEqual(['Alma', 'Cy', 'Bea']);
  });
  it('sorts by largest stock with nulls last both ways', () => {
    expect(names(filterAndSort(data, st({ sort: 'largest', dir: 'asc' })))).toEqual(['Cy', 'Bea', 'Alma']);
    expect(names(filterAndSort(data, st({ sort: 'largest', dir: 'desc' })))).toEqual(['Bea', 'Cy', 'Alma']);
  });
  it('breaks ties by name ascending, even when descending', () => {
    const ties = [c('Zed', { value: 1 }), c('Amy', { value: 1 }), c('Mo', { value: 1 })];
    expect(names(filterAndSort(ties, st({ sort: 'value', dir: 'desc' })))).toEqual(['Amy', 'Mo', 'Zed']);
    expect(names(filterAndSort(ties, st({ sort: 'value', dir: 'asc' })))).toEqual(['Amy', 'Mo', 'Zed']);
  });
  it('sorts names naturally and ignoring case', () => {
    const l = [c('client 10'), c('Client 2'), c('alpha')];
    expect(names(filterAndSort(l, DEFAULT_STATE))).toEqual(['alpha', 'Client 2', 'client 10']);
  });
  it('trims the query and ignores case', () => {
    expect(names(filterAndSort(data, st({ query: '  bEA ' })))).toEqual(['Bea']);
  });
  it('ignores accents in both directions', () => {
    const l = [c('José Álvarez'), c('Bea')];
    expect(names(filterAndSort(l, st({ query: 'jose alvarez' })))).toEqual(['José Álvarez']);
    expect(names(filterAndSort([c('Jose'), c('Bea')], st({ query: 'josé' })))).toEqual(['Jose']);
  });
  it('filters by type', () => {
    expect(names(filterAndSort(data, st({ type: 'FOUNDER' })))).toEqual(['Bea']);
    expect(names(filterAndSort(data, st({ type: 'INDIVIDUAL' })))).toEqual(['Alma', 'Cy']);
  });
  it('does not mutate the input', () => {
    const copy = [...data];
    filterAndSort(data, st({ sort: 'value', dir: 'desc' }));
    expect(data).toEqual(copy);
  });
});

describe('nextSort', () => {
  it('flips direction on the active column', () => {
    expect(nextSort(st({ sort: 'value', dir: 'desc' }), 'value').dir).toBe('asc');
    expect(nextSort(st({ sort: 'value', dir: 'asc' }), 'value').dir).toBe('desc');
  });
  it('starts numbers desc and name/type asc', () => {
    expect(nextSort(DEFAULT_STATE, 'gain')).toMatchObject({ sort: 'gain', dir: 'desc' });
    expect(nextSort(DEFAULT_STATE, 'largest')).toMatchObject({ sort: 'largest', dir: 'desc' });
    expect(nextSort(st({ sort: 'value', dir: 'desc' }), 'name')).toMatchObject({ sort: 'name', dir: 'asc' });
    expect(nextSort(st({ sort: 'value', dir: 'desc' }), 'type')).toMatchObject({ sort: 'type', dir: 'asc' });
  });
  it('keeps query and type filter', () => {
    expect(nextSort(st({ query: 'x', type: 'FOUNDER' }), 'value')).toMatchObject({ query: 'x', type: 'FOUNDER' });
  });
});

describe('parseTableState', () => {
  const sp = (s: string) => new URLSearchParams(s);
  it('defaults on empty', () => expect(parseTableState(sp(''))).toEqual(DEFAULT_STATE));
  it('reads valid values', () => {
    expect(parseTableState(sp('q=ann&type=FOUNDER&sort=value&dir=desc'))).toEqual({ query: 'ann', type: 'FOUNDER', sort: 'value', dir: 'desc' });
  });
  it('falls back on invalid values', () => {
    expect(parseTableState(sp('type=bogus&sort=nope&dir=up'))).toEqual(DEFAULT_STATE);
  });
  it('caps an overlong query', () => {
    expect(parseTableState(sp(`q=${'a'.repeat(500)}`)).query.length).toBe(100);
  });
});

describe('tableStateToParams', () => {
  it('omits defaults', () => expect(tableStateToParams(DEFAULT_STATE).toString()).toBe(''));
  it('round-trips', () => {
    const s = st({ query: 'a b', type: 'FOUNDER', sort: 'gain', dir: 'desc' });
    expect(parseTableState(tableStateToParams(s))).toEqual(s);
  });
});

describe('emptyStateMessage', () => {
  it('query only', () => expect(emptyStateMessage(st({ query: ' x ' }))).toBe('No clients match \u201cx\u201d.'));
  it('query and type', () => {
    expect(emptyStateMessage(st({ query: 'x', type: 'FOUNDER' }))).toBe('No founders match \u201cx\u201d.');
    expect(emptyStateMessage(st({ query: 'x', type: 'INDIVIDUAL' }))).toBe('No individuals match \u201cx\u201d.');
  });
  it('type only', () => {
    expect(emptyStateMessage(st({ type: 'FOUNDER' }))).toBe('No founders to show.');
    expect(emptyStateMessage(st({ type: 'INDIVIDUAL' }))).toBe('No individuals to show.');
  });
});
