'use client';

import { unstable_rethrow } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { saveTargetAllocation } from '@/app/actions';
import { SubmitButton } from '@/components/SubmitButton';
import { useToast } from '@/components/toast/ToastProvider';
import { count } from '@/lib/format';
import type { RebalancePlan } from '@/lib/queries';
import { driftLabel, fillFromHoldings, MAX_TARGET_ROWS, parseTargetRows, rawTotal, totalMessage, tradeLabel } from '@/lib/target-form';

function without(errors: Record<number, string>, key: number) {
  return Object.fromEntries(Object.entries(errors).filter(([k]) => Number(k) !== key)) as Record<number, string>;
}

/**
 * The page re-keys this component when the saved target changes, so a successful clear remounts it and any
 * focus request held in the old instance is lost. This module-level flag survives the remount: it is set
 * before the clear is sent and consumed once by the new instance, which focuses its first control.
 */
let focusOnNextMount: { clientId: string } | null = null;
const requestFocusOnNextMount = (request: { clientId: string } | null) => {
  focusOnNextMount = request;
};
/** Consumes the request on any mount; true only if it was made for this client and the target is now empty. */
const takeFocusOnNextMount = (clientId: string, savedCount: number) => {
  const request = focusOnNextMount;
  focusOnNextMount = null;
  return request !== null && request.clientId === clientId && savedCount === 0;
};

const GENERIC_ERROR = 'Something went wrong. Please try again.';

interface Row {
  key: number;
  ticker: string;
  targetPct: string;
}

interface Props {
  clientId: string;
  saved: { ticker: string; targetPct: number }[];
  positions: { ticker: string; weightPct: number }[];
  plan: RebalancePlan | null;
}

/** Editor for the client's target allocation, and the trades that would restore it. Re-mounted (via `key`) when the saved target changes. */
export function TargetAllocation({ clientId, saved, positions, plan }: Props) {
  const toast = useToast();
  const nextKey = useRef(saved.length); // keys 0..n-1 belong to the saved rows below
  const makeRow = (ticker = '', targetPct = ''): Row => ({ key: nextKey.current++, ticker, targetPct });
  const [rows, setRows] = useState<Row[]>(() => saved.map((s, i) => ({ key: i, ticker: s.ticker, targetPct: s.targetPct.toFixed(2) })));
  const [errors, setErrors] = useState<Record<number, string>>({}); // keyed by row key, not position
  const [fillNote, setFillNoteState] = useState<{ message: string; n: number } | null>(null);
  const noteCount = useRef(0);
  const setFillNote = (message: string | null) => {
    noteCount.current += 1; // a new key re-announces an identical note
    setFillNoteState(message ? { message, n: noteCount.current } : null);
  };
  const tickerInputs = useRef(new Map<number, HTMLInputElement>());
  const addRowButton = useRef<HTMLButtonElement>(null);
  type FocusTarget = { type: 'row'; key: number } | { type: 'add' } | { type: 'clear' };
  const focusTarget = useRef<FocusTarget | null>(null);
  const [, rerender] = useState(0);
  const setFocusTarget = (t: FocusTarget) => {
    focusTarget.current = t;
    rerender((n) => n + 1);
  };
  const [formError, setFormError] = useState<{ message: string; n: number } | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const errorCount = useRef(0);
  const clearButton = useRef<HTMLButtonElement>(null);

  const total = rawTotal(rows);
  const off = rows.length > 0 && (total === null || Math.round(total * 100) !== 10000);

  useEffect(() => {
    if (takeFocusOnNextMount(clientId, saved.length)) {
      addRowButton.current?.focus(); // after a clear there are no rows, so Add row is the first control
    }
    // Runs on mount only: later renders of the same instance must not consume a request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Moves focus after a render that added, removed or replaced elements.
  useEffect(() => {
    const t = focusTarget.current;
    if (!t) return;
    focusTarget.current = null;
    if (t.type === 'row') tickerInputs.current.get(t.key)?.focus();
    else if (t.type === 'add') addRowButton.current?.focus();
    else clearButton.current?.focus();
  });

  const update = (key: number, patch: Partial<Row>) => {
    setFillNote(null);
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setErrors((e) => {
      if (!(key in e)) return e;
      return without(e, key);
    });
  };
  function removeRow(key: number) {
    setFillNote(null);
    const i = rows.findIndex((r) => r.key === key);
    const next = rows[i + 1] ?? rows[i - 1];
    setRows((rs) => rs.filter((r) => r.key !== key));
    setErrors((e) => {
      return without(e, key);
    });
    setFocusTarget(next ? { type: 'row', key: next.key } : { type: 'add' });
  }
  function addRow() {
    setFillNote(null);
    const row = makeRow();
    setRows((rs) => [...rs, row]);
    setFocusTarget({ type: 'row', key: row.key });
  }
  const showFormError = (message: string) => {
    errorCount.current += 1;
    setFormError({ message, n: errorCount.current });
  };

  async function run(next: Parameters<typeof saveTargetAllocation>[1], success: string) {
    let result: Awaited<ReturnType<typeof saveTargetAllocation>>;
    try {
      result = await saveTargetAllocation(clientId, next);
    } catch (err) {
      unstable_rethrow(err);
      result = { error: GENERIC_ERROR };
    }
    if (result.error) {
      showFormError(result.error);
      toast.show({ kind: 'error', message: result.error });
      return false;
    }
    setFormError(null);
    toast.show({ kind: 'success', message: success });
    return true;
  }

  async function save() {
    setFillNote(null);
    const check = parseTargetRows(rows);
    if (!check.ok) {
      setErrors(Object.fromEntries(Object.entries(check.errors).map(([i, msg]) => [rows[Number(i)].key, msg])));
      showFormError(check.message ?? 'Fix the highlighted rows and try again.'); // local check: nothing is sent
      return;
    }
    setErrors({});
    await run(check.value.map((v) => ({ ticker: v.ticker, targetPct: String(v.targetPct) })), 'Target saved.');
  }

  async function clear() {
    setConfirmingClear(false);
    requestFocusOnNextMount({ clientId }); // set before sending: the remount can happen before this call returns
    let cleared = false;
    try {
      cleared = await run([], 'Target cleared.');
    } finally {
      if (!cleared) requestFocusOnNextMount(null); // also when an error (e.g. a sign-in redirect) is rethrown
    }
    if (cleared) {
      setRows([]);
      setErrors({});
      setFillNote(null);
      setFocusTarget({ type: 'add' }); // no rows are left, so the Add row button is the first control
    } else {
      setFocusTarget({ type: 'clear' });
    }
  }

  function fill() {
    const { rows: filled, truncated } = fillFromHoldings(positions);
    setErrors({});
    setFormError(null);
    if (filled.length === 0) {
      setFillNote('There are no holdings to fill from.');
      return;
    }
    const made = filled.map((r) => makeRow(r.ticker, r.targetPct));
    setRows(made);
    setFillNote(truncated ? `Only the ${MAX_TARGET_ROWS} largest holdings were filled.` : null);
    setFocusTarget({ type: 'row', key: made[0].key });
  }

  return (
    <section aria-labelledby="target-heading">
      <h2 id="target-heading">Target allocation</h2>
      <p className="muted">
        Set the share of the portfolio you want each ticker to make up. The table below shows the trades that would bring this portfolio back to the target you set. This ignores taxes, fees and which lots to sell.
      </p>

      <form action={save} noValidate aria-label="Target allocation" className="target-form">
        {rows.length > 0 && (
          <ul className="target-rows">
            {rows.map((r, i) => {
              const err = errors[r.key];
              return (
                <li key={r.key}>
                  <label>
                    <span className="visually-hidden">Ticker, row {i + 1}</span>
                    <input
                      ref={(el) => {
                        if (el) tickerInputs.current.set(r.key, el);
                        else tickerInputs.current.delete(r.key);
                      }}
                      value={r.ticker}
                      onChange={(e) => update(r.key, { ticker: e.target.value.toUpperCase() })}
                      maxLength={10}
                      placeholder="VTI"
                      autoComplete="off"
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `target-err-${r.key}` : undefined}
                    />
                  </label>
                  <label className="target-pct-label">
                    <span className="visually-hidden">Target percent, row {i + 1}</span>
                    <input
                      value={r.targetPct}
                      onChange={(e) => update(r.key, { targetPct: e.target.value })}
                      inputMode="decimal"
                      maxLength={6}
                      placeholder="25"
                      autoComplete="off"
                      className="target-pct"
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `target-err-${r.key}` : undefined}
                    />
                    <span aria-hidden="true"> %</span>
                  </label>
                  <button
                    type="button"
                    className="link-button link-button-danger"
                    aria-label={`Remove row ${i + 1}${r.ticker ? `, ${r.ticker}` : ''}`}
                    onClick={() => removeRow(r.key)}
                  >
                    Remove
                  </button>
                  {err && (
                    <p id={`target-err-${r.key}`} className="form-error target-row-error">
                      {err}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <p className={`target-total ${off ? 'neg' : ''}`}>
          {rows.length > 0 ? totalMessage(total) : 'No target set yet.'}
        </p>

        <div className="target-actions">
          <button ref={addRowButton} type="button" className="button button-secondary button-small" disabled={rows.length >= MAX_TARGET_ROWS} onClick={addRow}>
            Add row
          </button>
          <button type="button" className="button button-secondary button-small" disabled={positions.length === 0} onClick={fill}>
            Fill from current holdings
          </button>
          <SubmitButton pendingLabel="Saving…">Save target</SubmitButton>
          {saved.length > 0 &&
            (confirmingClear ? (
              <span
                className="row-actions"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setConfirmingClear(false);
                    setFocusTarget({ type: 'clear' });
                  }
                }}
              >
                <button type="button" className="link-button link-button-danger" onClick={clear} autoFocus>
                  Confirm clear
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setConfirmingClear(false);
                    setFocusTarget({ type: 'clear' });
                  }}
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button ref={clearButton} type="button" className="link-button link-button-danger" onClick={() => setConfirmingClear(true)}>
                Clear target
              </button>
            ))}
        </div>

        <p className="form-note" role="status">
          {fillNote && <span key={`note-${fillNote.n}`}>{fillNote.message} </span>}
          {formError && (
            <span key={formError.n} className="form-error">
              {formError.message}
            </span>
          )}
        </p>
      </form>

      {plan && plan.rows.length > 0 && (
        <>
          <h3 className="target-subheading">Trades to reach the target</h3>
          {plan.hasUnreliablePrices && <p className="notice">Some prices are demo or last-known values, so these share counts are estimates.</p>}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Ticker</th>
                  <th scope="col" className="num">Now</th>
                  <th scope="col" className="num">Target</th>
                  <th scope="col" className="num">Drift</th>
                  <th scope="col">Trade</th>
                </tr>
              </thead>
              <tbody>
                {plan.rows.map((r) => (
                  <tr key={r.ticker}>
                    <th scope="row">{r.ticker}</th>
                    <td className="num">{count(r.currentPct)}%</td>
                    <td className="num">{count(r.targetPct)}%</td>
                    <td className="num">{driftLabel(r.driftPct)}</td>
                    <td>{tradeLabel(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
