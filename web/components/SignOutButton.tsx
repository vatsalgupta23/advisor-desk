'use client';

import { useFormStatus } from 'react-dom';
import { signOut } from '@/app/auth-actions';

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="button button-quiet button-small" disabled={pending}>
      {pending ? 'Signing out…' : 'Sign out'}
    </button>
  );
}

/** A POST form, not a link: signing out changes state, so a prefetch or a stray GET must not trigger it. */
export function SignOutButton() {
  return (
    <form action={signOut}>
      <SubmitButton />
    </form>
  );
}
