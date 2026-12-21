'use client';

import { useActionState } from 'react';
import { createClient, type FormState } from '@/app/actions';
import { SubmitButton } from '@/components/SubmitButton';
import { useActionToast } from '@/components/toast/useActionToast';

export function NewClientForm() {
  const [state, action] = useActionState<FormState, FormData>(createClient, {});
  // Success redirects to the new client, which is the feedback; only errors toast.
  useActionToast(state);

  return (
    <form action={action} className="grid-form narrow">
      <label className="span-2">
        Full name
        <input name="name" required minLength={2} autoComplete="off" />
      </label>
      <label className="span-2">
        Email
        <input name="email" type="email" required autoComplete="off" />
      </label>
      <fieldset className="span-2">
        <legend>Client type</legend>
        <label className="check">
          <input type="radio" name="type" value="INDIVIDUAL" defaultChecked /> Individual investor
        </label>
        <label className="check">
          <input type="radio" name="type" value="FOUNDER" /> Startup founder
        </label>
      </fieldset>
      <div className="span-2 form-actions">
        <SubmitButton pendingLabel="Adding…">Add client</SubmitButton>
        {state.error && <span className="form-error" role="alert">{state.error}</span>}
      </div>
    </form>
  );
}
