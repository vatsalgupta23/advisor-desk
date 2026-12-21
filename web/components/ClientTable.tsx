'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClientListItem } from '@/lib/queries';
import { money, signedPct, tone } from '@/lib/format';
import {
  DEFAULT_STATE,
  emptyStateMessage,
  MAX_QUERY,
  filterAndSort,
  nextSort,
  parseTableState,
  tableStateToParams,
  type SortKey,
  type TableState,
} from '@/lib/client-table';

const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: 'name', label: 'Client', numeric: false },
  { key: 'type', label: 'Type', numeric: false },
  { key: 'value', label: 'Portfolio value', numeric: true },
  { key: 'gain', label: 'Gain since purchase', numeric: true },
  { key: 'largest', label: 'Largest single stock', numeric: true },
];

function Table({ clients, initial, urlQs }: { clients: ClientListItem[]; initial: TableState; urlQs: string }) {
  const pathname = usePathname();
  const [state, setState] = useState<TableState>(initial);
  const lastWritten = useRef(urlQs);
  const searchRef = useRef<HTMLInputElement>(null);

  // The URL changed by something other than this table (rail link, back or
  // forward): take the new state from it. Our own writes match lastWritten.
  useEffect(() => {
    if (urlQs === lastWritten.current) return;
    lastWritten.current = urlQs;
    setState(parseTableState(new URLSearchParams(urlQs)));
  }, [urlQs]);

  // Rows react to local state at once; the URL follows after a short pause so
  // typing doesn't cost a history entry or a server render per keystroke.
  useEffect(() => {
    const qs = tableStateToParams(state).toString();
    if (qs === lastWritten.current) return;
    const id = setTimeout(() => {
      lastWritten.current = qs;
      window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
    }, 250);
    return () => clearTimeout(id);
  }, [state, pathname]);

  const rows = useMemo(() => filterAndSort(clients, state), [clients, state]);

  return (
    <>
      <div className="table-tools">
        <div className="field">
          <label htmlFor="client-search">Search clients</label>
          <input
            id="client-search"
            ref={searchRef}
            type="search"
            value={state.query}
            maxLength={MAX_QUERY}
            autoComplete="off"
            onChange={(e) => setState((s) => ({ ...s, query: e.target.value }))}
          />
        </div>
        <div className="field">
          <label htmlFor="client-type">Client type</label>
          <select
            id="client-type"
            value={state.type}
            onChange={(e) => setState((s) => ({ ...s, type: e.target.value as TableState['type'] }))}
          >
            <option value="ALL">All clients</option>
            <option value="INDIVIDUAL">Individuals</option>
            <option value="FOUNDER">Founders</option>
          </select>
        </div>
        <p className="muted table-count" aria-live="polite" role="status">
          Showing {rows.length} of {clients.length} clients
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="empty-filter">
          <p>{emptyStateMessage(state)}</p>
          <button type="button" className="button button-secondary" onClick={() => {
              setState({ ...DEFAULT_STATE });
              searchRef.current?.focus();
            }}>
            Clear filters
          </button>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {COLUMNS.map((col) => {
                  const active = state.sort === col.key;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      className={col.numeric ? 'num' : undefined}
                      aria-sort={active ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    >
                      <button type="button" className="sort-button" onClick={() => setState((s) => nextSort(s, col.key))}>
                        {col.label}
                        <span aria-hidden="true" className="sort-mark">{active ? (state.dir === 'asc' ? '▲' : '▼') : ''}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/clients/${c.id}`}>{c.name}</Link></td>
                  <td>{c.type === 'FOUNDER' ? 'Founder' : 'Individual'}</td>
                  <td className="num">{money(c.portfolio.totalMarketValue)}</td>
                  <td className={`num ${tone(c.portfolio.unrealizedGainPct)}`}>{signedPct(c.portfolio.unrealizedGainPct)}</td>
                  <td className="num">
                    {c.portfolio.largestStock ? `${c.portfolio.largestStock.ticker} ${c.portfolio.largestStock.weightPct.toFixed(0)}%` : 'None'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Reads the initial state from the URL. Render inside <Suspense>. */
export function ClientTable({ clients }: { clients: ClientListItem[] }) {
  const params = useSearchParams();
  return <Table clients={clients} initial={parseTableState(params)} urlQs={params.toString()} />;
}

/** Suspense fallback: the same table with default state. */
export function ClientTableFallback({ clients }: { clients: ClientListItem[] }) {
  return <Table clients={clients} initial={DEFAULT_STATE} urlQs="" />;
}
