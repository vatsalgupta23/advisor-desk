'use client';

import { unstable_rethrow } from 'next/navigation';
import { useRef, useState } from 'react';
import { saveTargetAllocation } from '@/app/actions';
import { SubmitButton } from '@/components/SubmitButton';
import { useToast } from '@/components/toast/ToastProvider';
import { count, tone } from '@/lib/format';
import type { RebalancePlan } from '@/lib/queries';
import { driftLabel, fillFromHoldings, MAX_TARGET_ROWS, parseTargetRows, totalMessage, tradeLabel } from '@/lib/target-form';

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
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<{ message: string; n: number } | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const errorCount = useRef(0);
  const clearButton = useRef<HTMLButtonElement>(null);

  const parsed = parseTargetRows(rows);
  const total = parsed.ok ? 100 : parsed.total;

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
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
    const check = parseTargetRows(rows);
    if (!check.ok) {
      setErrors(check.errors);
      showFormError(check.message ?? 'Fix the highlighted rows and try again.'); // local check: nothing is sent
      return;
    }
    setErrors({});
    await run(check.value.map((v) => ({ ticker: v.ticker, targetPct: String(v.targetPct) })), 'Target saved.');
  }

  async function clear() {
    setConfirmingClear(false);
    if (await run([], 'Target cleared.')) {
      setRows([]);
      setErrors({});
    }
  }

  function fill() {
    setRows(fillFromHoldings(positions).map((r) => makeRow(r.ticker, r.targetPct)));
    setErrors({});
    setFormError(null);
  }

  return (
    <section aria-labelledby="target-heading">
      <h2 id="target-heading">Target allocation</h2>
      <p className="muted">
        Set the share of the portfolio each ticker should make up. The table below shows the trades that would bring this portfolio back to the target you set. This ignores taxes, fees and which lots to sell.
      </p>

      <form action={save} noValidate aria-label="Target allocation" className="target-form">
        {rows.length > 0 && (
          <ul className="target-rows">
            {rows.map((r, i) => {
              const err = errors[i];
              return (
                <li key={r.key}>
                  <label>
                    <span className="visually-hidden">Ticker, row {i + 1}</span>
                    <input
                      value={r.ticker}
                      onChange={(e) => update(r.key, { ticker: e.target.value.toUpperCase() })}
                      maxLength={10}
                      placeholder="VTI"
                      autoComplete="off"
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `target-err-${r.key}` : undefined}
                    />
                  </label>
                  <label>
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
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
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

        <p className={`target-total ${rows.length > 0 && !parsed.ok && parsed.total !== 100 ? 'neg' : ''}`}>
          {rows.length > 0 ? totalMessage(total) : 'No target set yet.'}
        </p>

        <div className="target-actions">
          <button type="button" className="button button-secondary button-small" disabled={rows.length >= MAX_TARGET_ROWS} onClick={() => setRows((rs) => [...rs, makeRow()])}>
            Add row
          </button>
          <button type="button" className="button button-secondary button-small" disabled={positions.length === 0} onClick={fill}>
            Fill from current holdings
          </button>
          <SubmitButton pendingLabel="Saving…">Save target</SubmitButton>
          {saved.length > 0 &&
            (confirmingClear ? (
              <span className="row-actions">
                <button type="button" className="link-button link-button-danger" onClick={clear} autoFocus>
                  Confirm clear
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setConfirmingClear(false);
                    requestAnimationFrame(() => clearButton.current?.focus());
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
                    <td className={`num ${tone(-r.driftPct)}`}>{driftLabel(r.driftPct)}</td>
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
