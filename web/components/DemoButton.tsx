'use client';

import { useActionState } from 'react';
import { demoSignIn } from '@/app/auth-actions';
import type { FormState } from '@/app/actions';

/** One click into the shared demo advisor, which holds sample clients only. */
export function DemoButton() {
  const [state, action, pending] = useActionState<FormState, FormData>(demoSignIn, {});

  return (
    <form action={action} className="demo">
      <p className="demo-copy">
        Just looking? Open a demo account filled with <strong>sample clients</strong>. Nothing there is real,
        and the demo data is reset from time to time.
      </p>
      <div className="form-actions">
        <button type="submit" className="button button-secondary" disabled={pending}>
          {pending ? 'Opening the demo…' : 'Try the demo'}
        </button>
        <span className="form-error" role="alert">{state.error}</span>
      </div>
    </form>
  );
}
