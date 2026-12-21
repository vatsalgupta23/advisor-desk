import type { ClientListItem } from '@/lib/queries';

export type SortKey = 'name' | 'type' | 'value' | 'gain' | 'largest';
export type TableState = {
  query: string;
  type: 'ALL' | 'INDIVIDUAL' | 'FOUNDER';
  sort: SortKey;
  dir: 'asc' | 'desc';
};

export const DEFAULT_STATE: TableState = { query: '', type: 'ALL', sort: 'name', dir: 'asc' };
export const MAX_QUERY = 100;

const SORT_KEYS: readonly SortKey[] = ['name', 'type', 'value', 'gain', 'largest'];
const TYPES: readonly TableState['type'][] = ['ALL', 'INDIVIDUAL', 'FOUNDER'];
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** Lower-case, accent-free form used for matching. */
function fold(s: string) {
  return s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

function number(c: ClientListItem, key: 'value' | 'gain' | 'largest'): number | null {
  if (key === 'value') return c.portfolio.totalMarketValue;
  if (key === 'gain') return c.portfolio.unrealizedGainPct;
  return c.portfolio.largestStock?.weightPct ?? null;
}

export function filterAndSort(clients: ClientListItem[], state: TableState): ClientListItem[] {
  const q = fold(state.query.trim());
  const rows = clients.filter(
    (c) => (state.type === 'ALL' || c.type === state.type) && (q === '' || fold(c.name).includes(q)),
  );
  const sign = state.dir === 'asc' ? 1 : -1;
  const byName = (a: ClientListItem, b: ClientListItem) => collator.compare(a.name, b.name);

  return rows.sort((a, b) => {
    let result = 0;
    if (state.sort === 'name') {
      return sign * byName(a, b);
    } else if (state.sort === 'type') {
      result = sign * collator.compare(a.type, b.type);
    } else {
      const x = number(a, state.sort);
      const y = number(b, state.sort);
      // Missing data goes last whichever way the column is sorted.
      if (x === null && y === null) result = 0;
      else if (x === null) return 1;
      else if (y === null) return -1;
      else result = sign * (x - y);
    }
    return result !== 0 ? result : byName(a, b);
  });
}

export function nextSort(state: TableState, key: SortKey): TableState {
  if (state.sort === key) return { ...state, dir: state.dir === 'asc' ? 'desc' : 'asc' };
  return { ...state, sort: key, dir: key === 'name' || key === 'type' ? 'asc' : 'desc' };
}

export function parseTableState(params: { get(name: string): string | null }): TableState {
  const sort = params.get('sort');
  const dir = params.get('dir');
  const type = params.get('type');
  return {
    query: (params.get('q') ?? '').slice(0, MAX_QUERY),
    type: TYPES.find((t) => t === type) ?? DEFAULT_STATE.type,
    sort: SORT_KEYS.find((k) => k === sort) ?? DEFAULT_STATE.sort,
    dir: dir === 'asc' || dir === 'desc' ? dir : DEFAULT_STATE.dir,
  };
}

/** Only non-default values are written, so the plain page keeps a clean URL. */
export function tableStateToParams(state: TableState): URLSearchParams {
  const p = new URLSearchParams();
  if (state.query.trim() !== '') p.set('q', state.query);
  if (state.type !== DEFAULT_STATE.type) p.set('type', state.type);
  if (state.sort !== DEFAULT_STATE.sort) p.set('sort', state.sort);
  if (state.dir !== DEFAULT_STATE.dir) p.set('dir', state.dir);
  return p;
}

/** Copy for the empty state, by which filters are active. */
export function emptyStateMessage(state: TableState): string {
  const q = state.query.trim();
  const noun = state.type === 'FOUNDER' ? 'founders' : state.type === 'INDIVIDUAL' ? 'individuals' : 'clients';
  if (q !== '') return `No ${noun} match \u201c${q}\u201d.`;
  return `No ${noun} to show.`;
}
