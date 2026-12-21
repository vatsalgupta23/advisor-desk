'use client';

import { useActionState } from 'react';
import { signIn, type AuthFormState } from '@/app/auth-actions';

export function SignInForm() {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signIn, {});

  return (
    <form action={action} className="auth-form" aria-describedby="sign-in-error">
      <label>
        Email
        <input name="email" type="email" defaultValue={state.email} required maxLength={254} autoComplete="email" />
      </label>
      <label>
        Password
        <input name="password" type="password" required maxLength={128} autoComplete="current-password" />
      </label>
      <p id="sign-in-error" className="form-error" role="alert">{state.error}</p>
      <button type="submit" className="button" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
