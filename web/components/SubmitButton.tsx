'use client';

import { useFormStatus } from 'react-dom';

/** Submit button for a form with a Server Action: disabled and relabelled while the action runs. */
export function SubmitButton({
  children,
  pendingLabel,
  className = 'button',
}: {
  children: React.ReactNode;
  pendingLabel: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-disabled={pending}>
      {pending ? pendingLabel : children}
    </button>
  );
}
