'use client';

import { unstable_rethrow } from 'next/navigation';
import { startTransition, useOptimistic, useRef, useState } from 'react';
import { removeHolding, restoreHolding, updateHolding } from '@/app/actions';
import { SubmitButton } from '@/components/SubmitButton';
import { useToast } from '@/components/toast/ToastProvider';
import { count, money, price, signedPct, tone } from '@/lib/format';
import { parseHoldingEdit, undoToastCopy } from '@/lib/holding-form';
import type { Position } from '@/lib/queries';

const SOURCE_NOTE = { LIVE: '', CACHED: '', STALE: 'Last known price', DEMO: 'Demo price' } as const;
const GENERIC_ERROR = 'Something went wrong. Please try again.';

type Change =
  | { type: 'remove'; id: string }
  | { type: 'edit'; id: string; shares: number; costBasisPerShare: number };

function applyChange(positions: Position[], change: Change): Position[] {
  if (change.type === 'remove') return positions.filter((p) => p.holdingId !== change.id);
  return positions.map((p) =>
    p.holdingId === change.id ? { ...p, shares: change.shares, costBasisPerShare: change.costBasisPerShare } : p,
  );
}

interface Totals {
  costBasis: number;
  marketValue: number;
  gain: number;
  gainPct: number;
}

export function HoldingsTable({ clientId, positions, totals }: { clientId: string; positions: Position[]; totals: Totals }) {
  const toast = useToast();
  const [shown, change] = useOptimistic(positions, applyChange);
  const [editingId, setEditingId] = useState<string | null>(null);
  // `local` errors come from the browser-side check and have no toast, so the inline message announces them.
  const [editError, setEditError] = useState<{ message: string; local: boolean; n: number } | null>(null);
  const errorCount = useRef(0);
  const [draft, setDraft] = useState({ shares: '', cost: '' });
  const editButtons = useRef(new Map<string, HTMLButtonElement>());

  function cancelEdit(id: string) {
    setEditingId(null);
    setEditError(null);
    // Wait for the Edit button to be rendered again before moving focus to it.
    requestAnimationFrame(() => editButtons.current.get(id)?.focus());
  }

  function startEdit(pos: Position) {
    const id = pos.holdingId;
    setDraft({ shares: String(pos.shares), cost: String(pos.costBasisPerShare) });
    setEditError(null);
    setEditingId(id);
  }

  async function save(id: string, form: FormData) {
    const parsed = parseHoldingEdit(form);
    if (!parsed.ok) {
      errorCount.current += 1; // a new key re-announces a repeated identical message
      setEditError({ message: parsed.error, local: true, n: errorCount.current }); // nothing is sent
      return;
    }
    setEditError(null);
    change({ type: 'edit', id, shares: parsed.value.shares, costBasisPerShare: parsed.value.costBasisPerShare });
    let result: Awaited<ReturnType<typeof updateHolding>>;
    try {
      result = await updateHolding({}, form);
    } catch (err) {
      unstable_rethrow(err);
      result = { error: GENERIC_ERROR };
    }
    if (result.error) {
      // The optimistic values revert when this transition ends; keep the editor open with the message.
      setEditError({ message: result.error, local: false, n: 0 });
      toast.show({ kind: 'error', message: result.error });
      return;
    }
    setEditingId(null);
    toast.show({ kind: 'success', message: 'Holding updated.' });
    requestAnimationFrame(() => editButtons.current.get(id)?.focus());
  }

  function remove(pos: Position) {
    if (editingId === pos.holdingId) setEditingId(null);
    // Move focus to a neighbouring row (or the add form) before this row disappears.
    // A neighbour in edit mode has no Edit button registered, so fall back to the other one, then the ticker input.
    const i = shown.findIndex((p) => p.holdingId === pos.holdingId);
    const neighbourIds = i === -1 ? [] : [shown[i + 1], shown[i - 1]].filter(Boolean).map((p) => p.holdingId);
    const neighbourTarget = () => {
      for (const id of neighbourIds) {
        const el = editButtons.current.get(id);
        if (el && el.isConnected) return el;
      }
      return null;
    };
    (neighbourTarget() ?? document.querySelector<HTMLInputElement>('input[name="ticker"]'))?.focus();
    startTransition(async () => {
      change({ type: 'remove', id: pos.holdingId });
      let result: Awaited<ReturnType<typeof removeHolding>>;
      try {
        result = await removeHolding(pos.holdingId);
      } catch (err) {
        unstable_rethrow(err);
        result = { ok: false, error: GENERIC_ERROR };
      }
      if (!result.ok) {
        toast.show({ kind: 'error', message: result.error });
        return;
      }
      const copy = undoToastCopy(pos.ticker, pos.shares, count);
      toast.show({
        kind: 'info',
        message: copy.message,
        durationMs: 8000,
        autoFocusAction: true,
        returnFocusTo: neighbourTarget,
        action: {
          label: copy.actionLabel,
          // The toast provider does not catch errors, so every failure is turned into a toast here.
          // Run in a transition so Next handles a session-expiry redirect; other errors become a toast.
          run: () => {
            startTransition(async () => {
              try {
                const restored = await restoreHolding({
                  clientId,
                  ticker: pos.ticker,
                  shares: pos.shares,
                  costBasisPerShare: pos.costBasisPerShare,
                });
                if (restored.error) toast.show({ kind: 'error', message: restored.error });
                else toast.show({ kind: 'success', message: `Restored ${pos.ticker}.` });
              } catch (err) {
                unstable_rethrow(err);
                toast.show({ kind: 'error', message: GENERIC_ERROR });
              }
            });
          },
        },
      });
    });
  }

  if (shown.length === 0) return <p className="muted">No holdings yet. Add the client&apos;s first position below.</p>;

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Ticker</th>
            <th scope="col" className="num">Shares</th>
            <th scope="col" className="num">Paid</th>
            <th scope="col" className="num">Price</th>
            <th scope="col" className="num">Value</th>
            <th scope="col" className="num">Gain</th>
            <th scope="col" className="num">Weight</th>
            <th scope="col"><span className="visually-hidden">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((pos) => {
            const editing = editingId === pos.holdingId;
            const formId = `edit-${pos.holdingId}`;
            return (
              <tr
                key={pos.holdingId}
                onKeyDown={
                  editing
                    ? (e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelEdit(pos.holdingId);
                        }
                      }
                    : undefined
                }
              >
                <th scope="row">{pos.ticker}</th>
                {editing ? (
                  <>
                    <td className="num">
                      <label className="visually-hidden" htmlFor={`${formId}-shares`}>Shares of {pos.ticker}</label>
                      <input
                        id={`${formId}-shares`}
                        form={formId}
                        name="shares"
                        type="number"
                        step="any"
                        required
                        autoFocus
                        value={draft.shares}
                        onChange={(e) => setDraft((d) => ({ ...d, shares: e.target.value }))}
                        className="edit-input"
                        aria-invalid={editError ? true : undefined}
                        aria-describedby={editError ? `${formId}-error` : undefined}
                      />
                    </td>
                    <td className="num">
                      <label className="visually-hidden" htmlFor={`${formId}-cost`}>Price paid per share of {pos.ticker}</label>
                      <input
                        id={`${formId}-cost`}
                        form={formId}
                        name="costBasisPerShare"
                        type="number"
                        step="any"
                        required
                        value={draft.cost}
                        onChange={(e) => setDraft((d) => ({ ...d, cost: e.target.value }))}
                        className="edit-input"
                        aria-invalid={editError ? true : undefined}
                        aria-describedby={editError ? `${formId}-error` : undefined}
                      />
                    </td>
                  </>
                ) : (
                  <>
                    <td className="num">{count(pos.shares)}</td>
                    <td className="num">{price(pos.costBasisPerShare)}</td>
                  </>
                )}
                <td className="num">
                  {price(pos.price)}
                  {SOURCE_NOTE[pos.priceSource] && <span className="source">{SOURCE_NOTE[pos.priceSource]}</span>}
                </td>
                <td className="num">{money(pos.marketValue)}</td>
                <td className={`num ${tone(pos.unrealizedGain)}`}>{signedPct(pos.unrealizedGainPct)}</td>
                <td className="num">{pos.weightPct.toFixed(1)}%</td>
                <td>
                  {editing ? (
                    <form
                      id={formId}
                      action={(fd) => save(pos.holdingId, fd)}
                      noValidate
                    >
                      <input type="hidden" name="holdingId" value={pos.holdingId} />
                      <div className="row-actions">
                        <SubmitButton pendingLabel="Saving…" className="link-button">Save</SubmitButton>
                        <button type="button" className="link-button" onClick={() => cancelEdit(pos.holdingId)}>Cancel</button>
                      </div>
                      {editError && (
                        <p key={editError.n} id={`${formId}-error`} className="form-error edit-error" role={editError.local ? 'alert' : undefined}>{editError.message}</p>
                      )}
                    </form>
                  ) : (
                    <div className="row-actions">
                      <button
                        type="button"
                        className="link-button"
                        aria-label={`Edit ${pos.ticker}`}
                        ref={(el) => {
                          if (el) editButtons.current.set(pos.holdingId, el);
                          else editButtons.current.delete(pos.holdingId);
                        }}
                        onClick={() => startEdit(pos)}
                      >
                        Edit
                      </button>
                      <button type="button" className="link-button link-button-danger" aria-label={`Remove ${pos.ticker}`} onClick={() => remove(pos)}>
                        Remove
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td />
            <td className="num">{money(totals.costBasis)}</td>
            <td />
            <td className="num">{money(totals.marketValue)}</td>
            <td className={`num ${tone(totals.gain)}`}>{signedPct(totals.gainPct)}</td>
            <td className="num">100%</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
