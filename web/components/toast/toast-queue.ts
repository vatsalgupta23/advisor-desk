export type Toast = {
  id: string;
  kind: 'success' | 'error' | 'info';
  message: string;
  action?: { label: string; run: () => void | Promise<void> };
  /** Focus the action button when the toast appears (keyboard users can reach Undo within the timeout). */
  autoFocusAction?: boolean;
  /** Where focus goes when this toast closes while focus is inside it; null falls back to the add-holding ticker input. */
  returnFocusTo?: () => HTMLElement | null;
  durationMs: number;
};

/** At most this many toasts are visible; the oldest is dropped first. */
export const MAX_TOASTS = 3;

export function pushToast(queue: Toast[], toast: Toast): Toast[] {
  return [...queue, toast].slice(-MAX_TOASTS);
}

export function dismissToast(queue: Toast[], id: string): Toast[] {
  return queue.some((t) => t.id === id) ? queue.filter((t) => t.id !== id) : queue;
}

/** Drops toasts that carry an action (e.g. Undo); plain toasts stay. Returns the same array when nothing is dropped. */
export function dropActionToasts(queue: Toast[]): Toast[] {
  return queue.some((t) => t.action) ? queue.filter((t) => !t.action) : queue;
}
