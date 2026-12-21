'use client';

import { unstable_rethrow } from 'next/navigation';
import { startTransition, useOptimistic, useRef, useState } from 'react';
import { addNote, deleteNote } from '@/app/actions';
import { SubmitButton } from '@/components/SubmitButton';
import { useToast } from '@/components/toast/ToastProvider';
import type { ClientNote } from '@/lib/queries';
import { NOTE_MAX, noteCountLabel, parseNoteInput } from '@/lib/task-form';

const GENERIC_ERROR = 'Something went wrong. Please try again.';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Dated notes for one client, newest first. */
export function ClientNotes({ clientId, notes }: { clientId: string; notes: ClientNote[] }) {
  const toast = useToast();
  const [shown, removeShown] = useOptimistic(notes, (list, id: string) => list.filter((n) => n.id !== id));
  const [body, setBody] = useState('');
  const [error, setError] = useState<{ message: string; n: number } | null>(null);
  const errorCount = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const deleteButtons = useRef(new Map<string, HTMLButtonElement>());

  const showError = (message: string) => {
    errorCount.current += 1;
    setError({ message, n: errorCount.current });
  };

  async function submit() {
    const parsed = parseNoteInput(body);
    if (!parsed.ok) {
      showError(parsed.error); // local check: nothing is sent
      return;
    }
    let result: Awaited<ReturnType<typeof addNote>>;
    try {
      result = await addNote(clientId, parsed.value);
    } catch (err) {
      unstable_rethrow(err);
      result = { error: GENERIC_ERROR };
    }
    if (result.error) {
      showError(result.error);
      toast.show({ kind: 'error', message: result.error });
      return;
    }
    setError(null);
    setBody('');
    toast.show({ kind: 'success', message: 'Note added.' });
  }

  function remove(note: ClientNote) {
    const i = shown.findIndex((n) => n.id === note.id);
    const neighbours = i === -1 ? [] : [shown[i + 1], shown[i - 1]].filter(Boolean).map((n) => n.id);
    const target = (): HTMLElement | null => {
      for (const id of neighbours) {
        const el = deleteButtons.current.get(id);
        if (el && el.isConnected) return el;
      }
      return heading.current;
    };
    target()?.focus();
    startTransition(async () => {
      removeShown(note.id);
      let result: Awaited<ReturnType<typeof deleteNote>>;
      try {
        result = await deleteNote(note.id);
      } catch (err) {
        unstable_rethrow(err);
        result = { ok: false, error: GENERIC_ERROR };
      }
      if (!result.ok) {
        toast.show({ kind: 'error', message: result.error });
        return;
      }
      toast.show({
        kind: 'info',
        message: 'Deleted a note.',
        durationMs: 8000,
        autoFocusAction: true,
        returnFocusTo: target,
        action: {
          label: 'Undo',
          run: () => {
            startTransition(async () => {
              try {
                const restored = await addNote(clientId, note.body);
                if (restored.error) toast.show({ kind: 'error', message: restored.error });
                else toast.show({ kind: 'success', message: 'Note restored.' });
              } catch (err) {
                unstable_rethrow(err);
                toast.show({ kind: 'error', message: GENERIC_ERROR });
              }
            });
          },
        },
      });
    });
  }

  const over = body.trim().length > NOTE_MAX;

  return (
    <section aria-labelledby="notes-heading">
      <h2 id="notes-heading" ref={heading} tabIndex={-1}>Notes</h2>

      <form action={submit} noValidate className="note-form" aria-label="Add a note">
        <label>
          New note
          <textarea
            ref={textarea}
            name="body"
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            aria-describedby="note-count"
            aria-invalid={error ? true : undefined}
          />
        </label>
        <div className="note-form-row">
          {/* Not a live region: a count announced on every keystroke would be noise. */}
          <span id="note-count" className={`note-count ${over ? 'neg' : ''}`}>{noteCountLabel(body.length)}</span>
          <SubmitButton pendingLabel="Adding…">Add note</SubmitButton>
        </div>
        <p className="form-note" role="status">
          {error && <span key={error.n} className="form-error">{error.message}</span>}
        </p>
      </form>

      {shown.length === 0 ? (
        <p className="muted">No notes yet.</p>
      ) : (
        <ul className="note-list">
          {shown.map((n) => (
            <li key={n.id}>
              <div className="note-meta">
                <time dateTime={n.createdAt} suppressHydrationWarning>{when(n.createdAt)}</time>
                <button
                  type="button"
                  className="link-button link-button-danger"
                  aria-label={`Delete note from ${when(n.createdAt)}`}
                  ref={(el) => {
                    if (el) deleteButtons.current.set(n.id, el);
                    else deleteButtons.current.delete(n.id);
                  }}
                  onClick={() => remove(n)}
                >
                  Delete
                </button>
              </div>
              <p className="note-body">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
