export type Toast = {
  id: string;
  kind: 'success' | 'error' | 'info';
  message: string;
  action?: { label: string; run: () => void | Promise<void> };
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
