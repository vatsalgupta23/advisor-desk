'use client';

import { unstable_rethrow } from 'next/navigation';
import { startTransition, useOptimistic, useRef, useState } from 'react';
import { addTask, deleteTask, setTaskDone } from '@/app/actions';
import { SubmitButton } from '@/components/SubmitButton';
import { useToast } from '@/components/toast/ToastProvider';
import { longDate } from '@/lib/format';
import type { ClientTask } from '@/lib/queries';
import { MAX_DUE, MIN_DUE, parseTaskInput, TITLE_MAX } from '@/lib/task-form';

const GENERIC_ERROR = 'Something went wrong. Please try again.';

type Change = { type: 'done'; id: string; done: boolean } | { type: 'remove'; id: string };

function applyChange(tasks: ClientTask[], change: Change): ClientTask[] {
  if (change.type === 'remove') return tasks.filter((t) => t.id !== change.id);
  // Flip in place; the server's order (open first, then done) arrives with the refreshed page.
  return tasks.map((t) => (t.id === change.id ? { ...t, doneAt: change.done ? new Date().toISOString() : null } : t));
}

/** Follow-up tasks for one client. `today` is the UTC calendar date (YYYY-MM-DD). */
export function ClientTasks({ clientId, tasks, today }: { clientId: string; tasks: ClientTask[]; today: string }) {
  const toast = useToast();
  const [shown, change] = useOptimistic(tasks, applyChange);
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<{ message: string; n: number } | null>(null);
  const errorCount = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const checkboxes = useRef(new Map<string, HTMLInputElement>());

  const showError = (message: string) => {
    errorCount.current += 1; // a new key re-announces a repeated identical message
    setError({ message, n: errorCount.current });
  };

  async function submit(fd: FormData) {
    const parsed = parseTaskInput({ title: fd.get('title'), dueDate: fd.get('dueDate') });
    if (!parsed.ok) {
      showError(parsed.error); // local check: nothing is sent
      return;
    }
    let result: Awaited<ReturnType<typeof addTask>>;
    try {
      result = await addTask(clientId, parsed.value);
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
    formRef.current?.reset();
    toast.show({ kind: 'success', message: 'Task added.' });
  }

  function toggle(task: ClientTask, done: boolean) {
    startTransition(async () => {
      change({ type: 'done', id: task.id, done });
      let result: Awaited<ReturnType<typeof setTaskDone>>;
      try {
        result = await setTaskDone(task.id, done);
      } catch (err) {
        unstable_rethrow(err);
        result = { ok: false, error: GENERIC_ERROR };
      }
      // On failure the optimistic value reverts when this transition ends.
      if (!result.ok) toast.show({ kind: 'error', message: result.error });
    });
  }

  function remove(task: ClientTask) {
    const i = shown.findIndex((t) => t.id === task.id);
    const neighbours = i === -1 ? [] : [shown[i + 1], shown[i - 1]].filter(Boolean).map((t) => t.id);
    const target = () => {
      for (const id of neighbours) {
        const el = checkboxes.current.get(id);
        if (el && el.isConnected) return el;
      }
      return heading.current;
    };
    target()?.focus();
    startTransition(async () => {
      change({ type: 'remove', id: task.id });
      let result: Awaited<ReturnType<typeof deleteTask>>;
      try {
        result = await deleteTask(task.id);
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
        message: `Deleted task: ${task.title}`,
        durationMs: 8000,
        autoFocusAction: true,
        returnFocusTo: target,
        action: {
          label: 'Undo',
          run: () => {
            startTransition(async () => {
              try {
                const restored = await addTask(clientId, { title: task.title, dueDate: task.dueDate });
                if (restored.error) {
                  toast.show({ kind: 'error', message: restored.error });
                  return;
                }
                // A done task comes back open; mark it done again so it is not shown as overdue.
                if (task.doneAt && restored.id) {
                  const again = await setTaskDone(restored.id, true);
                  if (!again.ok) {
                    toast.show({ kind: 'error', message: 'Task restored, but it could not be marked done again.' });
                    return;
                  }
                }
                toast.show({ kind: 'success', message: 'Task restored.' });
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

  return (
    <section aria-labelledby="tasks-heading">
      <h2 id="tasks-heading" ref={heading} tabIndex={-1}>Follow-up tasks</h2>

      {shown.length === 0 ? (
        <p className="muted">No tasks yet. Add a follow-up below.</p>
      ) : (
        <ul className="task-list">
          {shown.map((t) => {
            const done = t.doneAt !== null;
            const overdue = !done && t.dueDate < today;
            return (
              <li key={t.id} className={done ? 'task task-done' : 'task'}>
                <label className="task-check">
                  <input
                    type="checkbox"
                    checked={done}
                    ref={(el) => {
                      if (el) checkboxes.current.set(t.id, el);
                      else checkboxes.current.delete(t.id);
                    }}
                    onChange={(e) => toggle(t, e.target.checked)}
                  />
                  <span className="task-title">
                    {t.title}
                  </span>
                </label>
                <span className="task-due">
                  {overdue && <span className="badge badge-warning">Overdue</span>} {done ? 'Was due' : 'Due'} {longDate(t.dueDate)}
                </span>
                <button type="button" className="link-button link-button-danger" aria-label={`Delete task: ${t.title}`} onClick={() => remove(t)}>
                  Delete
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form ref={formRef} action={submit} noValidate className="inline-form" aria-label="Add a task">
        <label className="task-title-field">
          Task
          <input name="title" maxLength={TITLE_MAX} placeholder="Send the 83(b) copy" autoComplete="off" />
        </label>
        <label>
          Due date
          <input name="dueDate" type="date" min={MIN_DUE} max={MAX_DUE} aria-describedby="task-utc-hint" />
        </label>
        <SubmitButton pendingLabel="Adding…">Add task</SubmitButton>
        <p className="form-note" id="task-utc-hint">Due dates use UTC.</p>
        <p className="form-note" role="status">
          {error && <span key={error.n} className="form-error">{error.message}</span>}
        </p>
      </form>
    </section>
  );
}
