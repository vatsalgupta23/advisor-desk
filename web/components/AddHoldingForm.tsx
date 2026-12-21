'use client';

import { useActionState, useEffect, useRef } from 'react';
import { addHolding, type FormState } from '@/app/actions';
import { SubmitButton } from '@/components/SubmitButton';
import { useActionToast } from '@/components/toast/useActionToast';

/**
 * A client component because it needs state: the pending spinner and the error message.
 * The actual work happens in the `addHolding` Server Action.
 */
export function AddHoldingForm({ clientId }: { clientId: string }) {
  const [state, action] = useActionState<FormState, FormData>(addHolding, {});
  const formRef = useRef<HTMLFormElement>(null);
  useActionToast(state, 'Holding added.');

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="inline-form" aria-label="Add a holding">
      <input type="hidden" name="clientId" value={clientId} />
      <label>
        Ticker
        <input name="ticker" required maxLength={10} placeholder="VTI" autoComplete="off" />
      </label>
      <label>
        Shares
        <input name="shares" type="number" step="any" min="0" required placeholder="100" />
      </label>
      <label>
        Price paid per share
        <input name="costBasisPerShare" type="number" step="0.01" min="0" required placeholder="250.00" />
      </label>
      <SubmitButton pendingLabel="Adding…">Add holding</SubmitButton>
      <p className="form-note" role="status">
        {state.error ? <span className="form-error">{state.error}</span> : 'Adding a ticker the client already owns averages the cost.'}
      </p>
    </form>
  );
}
