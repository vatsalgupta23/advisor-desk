'use client';

import { useActionState } from 'react';
import { signUp, type AuthFormState } from '@/app/auth-actions';

export function SignUpForm() {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signUp, {});

  return (
    <form action={action} className="auth-form" aria-describedby="sign-up-error">
      <label>
        Your name
        <input name="name" defaultValue={state.name} required minLength={2} maxLength={200} autoComplete="name" />
      </label>
      <label>
        Email
        <input name="email" type="email" defaultValue={state.email} required maxLength={254} autoComplete="email" />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          required
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
          aria-describedby="password-hint"
        />
        <span id="password-hint" className="field-hint">At least 12 characters.</span>
      </label>
      <p id="sign-up-error" className="form-error" role="alert">{state.error}</p>
      <button type="submit" className="button" disabled={pending}>
        {pending ? 'Creating your account…' : 'Create account'}
      </button>
    </form>
  );
}
