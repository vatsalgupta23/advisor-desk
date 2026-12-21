'use client';

import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { dismissToast, dropActionToasts, pushToast, type Toast } from './toast-queue';

type ShowInput = Omit<Toast, 'id' | 'durationMs'> & { durationMs?: number };
type ToastApi = { show(t: ShowInput): string; dismiss(id: string): void };

const DEFAULT_DURATION_MS = 6000;
const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>');
  return api;
}

/** Messages are rendered as text only, never as HTML. */
function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  const remaining = useRef(toast.durationMs);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hovered = useRef(false);
  const focused = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);

  // Closes the toast; if focus was inside it, hand focus back so it is not lost to <body>.
  const close = useCallback(() => {
    const hadFocus = !!root.current?.contains(document.activeElement);
    onDismiss(toast.id);
    const returnTo = toast.returnFocusTo;
    if (hadFocus && returnTo) {
      requestAnimationFrame(() => {
        const target = returnTo();
        const fallback = document.querySelector<HTMLElement>('input[name="ticker"]');
        (target && target.isConnected ? target : fallback)?.focus();
      });
    }
  }, [onDismiss, toast.id, toast.returnFocusTo]);

  const start = useCallback(() => {
    if (timer.current) return;
    startedAt.current = Date.now();
    timer.current = setTimeout(close, remaining.current);
  }, [close]);

  useEffect(() => {
    if (toast.autoFocusAction) actionButton.current?.focus();
    // Only on first appearance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pause = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
  }, []);

  useEffect(() => {
    // The autofocus effect above runs first: its onFocus finds no timer to pause yet,
    // so only arm the timer if the toast is not already focused or hovered.
    if (!focused.current && !hovered.current) start();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [start]);

  const sync = () => (hovered.current || focused.current ? pause() : start());

  return (
    <div
      ref={root}
      className={`toast toast-${toast.kind}`}
      role={toast.kind === 'error' ? 'alert' : undefined}
      onMouseEnter={() => { hovered.current = true; sync(); }}
      onMouseLeave={() => { hovered.current = false; sync(); }}
      onFocus={() => { focused.current = true; sync(); }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        focused.current = false;
        sync();
      }}
    >
      <span className="toast-message">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          className="toast-action"
          ref={actionButton}
          onClick={() => {
            close();
            void toast.action?.run();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" className="toast-close" aria-label="Dismiss" onClick={close}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<Toast[]>([]);
  const counter = useRef(0);
  const pathname = usePathname();

  // An Undo (or any action) belongs to the page it was shown on; plain messages may stay.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setQueue(dropActionToasts);
  }

  const dismiss = useCallback((id: string) => setQueue((q) => dismissToast(q, id)), []);
  const show = useCallback((input: ShowInput) => {
    counter.current += 1;
    const id = `toast-${counter.current}`;
    const toast: Toast = { ...input, id, durationMs: input.durationMs ?? DEFAULT_DURATION_MS };
    setQueue((q) => pushToast(q, toast));
    return id;
  }, []);

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {queue.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
