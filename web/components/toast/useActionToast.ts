'use client';

import { useEffect, useRef } from 'react';
import { useToast } from './ToastProvider';

/** Shows a toast once per action result: an error toast on `error`, a success toast on `ok`. */
export function useActionToast(state: { error?: string; ok?: boolean }, successMessage?: string) {
  const { show } = useToast();
  const seen = useRef(state);

  useEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (state.error) show({ kind: 'error', message: state.error });
    else if (state.ok && successMessage) show({ kind: 'success', message: successMessage });
  }, [state, show, successMessage]);
}
