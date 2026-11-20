'use client';

import { useActionState } from 'react';
import { createClient, type FormState } from '@/app/actions';

export function NewClientForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createClient, {});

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
        <button type="submit" className="button" disabled={pending}>
          {pending ? 'Adding…' : 'Add client'}
        </button>
        {state.error && <span className="form-error" role="alert">{state.error}</span>}
      </div>
    </form>
  );
}
