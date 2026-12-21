'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { gql, GraphQLRequestError, isUnauthenticated } from '@/lib/graphql';
import { clearSessionCookie } from '@/lib/session';
import { EXPIRED_SIGN_IN } from '@/lib/auth';
import { checkCsvText, isDefiniteImportFailure, RATE_LIMITED_IMPORT, UNCERTAIN_IMPORT, type ImportPreviewData } from '@/lib/import-file';
import { IMPORT_HOLDINGS, PREVIEW_HOLDINGS_IMPORT, ADD_HOLDING, ADD_NOTE, ADD_TASK, DELETE_NOTE, DELETE_TASK, SET_TASK_DONE, CREATE_CLIENT, REMOVE_HOLDING, SET_TARGET_ALLOCATION, UPDATE_HOLDING, UPSERT_FOUNDER } from '@/lib/queries';
import { isUuid, parseHoldingEdit, validateRestore, type RestoreInput } from '@/lib/holding-form';
import { parseNoteInput, parseTaskInput } from '@/lib/task-form';
import { parseTargetRows, type TargetRowInput } from '@/lib/target-form';

/**
 * Server Actions: functions the browser can call from a <form>, but which run on the server.
 * Each one calls a GraphQL mutation, then tells Next.js to re-render the affected pages.
 */

export interface FormState {
  error?: string;
  ok?: boolean;
  /** Set by addTask: the id of the task it created. */
  id?: string;
}

const errorMessage = (err: unknown) =>
  err instanceof GraphQLRequestError ? err.message : 'Something went wrong. Please try again.';

/**
 * The session expired or was revoked mid-visit: drop the cookie (actions may set cookies) and send
 * the advisor to sign in again. Any other error is returned to the caller.
 */
async function signOutIfUnauthenticated(err: unknown): Promise<void> {
  if (!isUnauthenticated(err)) return;
  await clearSessionCookie();
  redirect(EXPIRED_SIGN_IN);
}

const failed = async (err: unknown): Promise<FormState> => {
  await signOutIfUnauthenticated(err);
  return { error: errorMessage(err) };
};

export async function addHolding(_prev: FormState, form: FormData): Promise<FormState> {
  const clientId = String(form.get('clientId'));
  try {
    await gql(ADD_HOLDING, {
      input: {
        clientId,
        ticker: String(form.get('ticker') ?? '').trim(),
        shares: Number(form.get('shares')),
        costBasisPerShare: Number(form.get('costBasisPerShare')),
      },
    });
  } catch (err) {
    return failed(err);
  }
  revalidatePath('/', 'layout'); // refreshes the client rail totals too
  return { ok: true };
}

export async function updateHolding(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = parseHoldingEdit(form);
  if (!parsed.ok) return { error: parsed.error };
  try {
    await gql(UPDATE_HOLDING, { input: parsed.value });
  } catch (err) {
    return failed(err);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function removeHolding(holdingId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(holdingId)) return { ok: false, error: 'That holding could not be found.' };
  try {
    await gql(REMOVE_HOLDING, { id: holdingId });
  } catch (err) {
    const { error } = await failed(err);
    return { ok: false, error: error ?? 'Something went wrong. Please try again.' };
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Undo for a removal: adds the holding back. If the ticker was re-added meanwhile, the API averages the cost. */
export async function restoreHolding(input: RestoreInput): Promise<FormState> {
  const invalid = validateRestore(input);
  if (invalid) return { error: invalid };
  try {
    await gql(ADD_HOLDING, {
      input: { clientId: input.clientId, ticker: input.ticker, shares: input.shares, costBasisPerShare: input.costBasisPerShare },
    });
  } catch (err) {
    return failed(err);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

/**
 * Replaces the client's target allocation. An empty list clears it. Rows are validated here as well as
 * in the API; the editor sends them as plain data rather than form fields.
 */
export async function saveTargetAllocation(clientId: string, rows: TargetRowInput[]): Promise<FormState> {
  if (!isUuid(clientId)) return { error: 'That client could not be found.' };
  if (!Array.isArray(rows)) return { error: 'Nothing to save.' };
  let targets: { ticker: string; targetPct: number }[] = [];
  if (rows.length > 0) {
    const clean = rows.map((r) => ({ ticker: String(r?.ticker ?? ''), targetPct: String(r?.targetPct ?? '') }));
    const parsed = parseTargetRows(clean);
    if (!parsed.ok) return { error: parsed.message ?? Object.values(parsed.errors)[0] ?? 'Check the target rows.' };
    targets = parsed.value;
  }
  try {
    await gql(SET_TARGET_ALLOCATION, { input: { clientId, targets } });
  } catch (err) {
    return failed(err);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

type Outcome = { ok: true } | { ok: false; error: string };
const outcome = async (err: unknown): Promise<Outcome> => {
  const { error } = await failed(err);
  return { ok: false, error: error ?? 'Something went wrong. Please try again.' };
};

export async function addNote(clientId: string, body: string): Promise<FormState> {
  if (!isUuid(clientId)) return { error: 'That client could not be found.' };
  const parsed = parseNoteInput(body);
  if (!parsed.ok) return { error: parsed.error };
  try {
    await gql(ADD_NOTE, { clientId, body: parsed.value });
  } catch (err) {
    return failed(err);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function deleteNote(id: string): Promise<Outcome> {
  if (!isUuid(id)) return { ok: false, error: 'That note could not be found.' };
  try {
    await gql(DELETE_NOTE, { id });
  } catch (err) {
    return outcome(err);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function addTask(clientId: string, input: { title: string; dueDate: string }): Promise<FormState> {
  if (!isUuid(clientId)) return { error: 'That client could not be found.' };
  const parsed = parseTaskInput(input ?? {});
  if (!parsed.ok) return { error: parsed.error };
  let id: string | undefined;
  try {
    const data = await gql<{ addTask: { id: string } }>(ADD_TASK, { input: { clientId, ...parsed.value } });
    id = data.addTask?.id;
  } catch (err) {
    return failed(err);
  }
  revalidatePath('/', 'layout'); // the overview's "needs attention" list changes too
  return { ok: true, id };
}

export async function setTaskDone(id: string, done: boolean): Promise<Outcome> {
  if (!isUuid(id)) return { ok: false, error: 'That task could not be found.' };
  try {
    await gql(SET_TASK_DONE, { id, done: done === true });
  } catch (err) {
    return outcome(err);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function deleteTask(id: string): Promise<Outcome> {
  if (!isUuid(id)) return { ok: false, error: 'That task could not be found.' };
  try {
    await gql(DELETE_TASK, { id });
  } catch (err) {
    return outcome(err);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** A refusal that wrote nothing: the rate limit gets its own plain message, the rest keep the API's wording. */
async function importRefusal(err: unknown): Promise<{ ok: false; error: string }> {
  if (err instanceof GraphQLRequestError && err.code === 'TOO_MANY_REQUESTS') return { ok: false, error: RATE_LIMITED_IMPORT };
  return outcome(err) as Promise<{ ok: false; error: string }>;
}

/** Checks a holdings CSV without saving anything. The text travels in GraphQL variables, never in the query. */
export async function previewImport(
  clientId: string,
  csv: string,
): Promise<{ ok: true; preview: ImportPreviewData } | { ok: false; error: string }> {
  if (!isUuid(clientId)) return { ok: false, error: 'That client could not be found.' };
  if (typeof csv !== 'string') return { ok: false, error: 'Choose a CSV file first.' };
  const tooBig = checkCsvText(csv);
  if (tooBig) return { ok: false, error: tooBig };
  try {
    const data = await gql<{ previewHoldingsImport: ImportPreviewData }>(PREVIEW_HOLDINGS_IMPORT, { clientId, csv });
    return { ok: true, preview: data.previewHoldingsImport };
  } catch (err) {
    return importRefusal(err);
  }
}

/** Imports every row of the CSV or none of them; the API checks the file again before writing. */
export async function runImport(
  clientId: string,
  csv: string,
): Promise<{ ok: true; imported: number } | { ok: false; error: string; uncertain?: boolean }> {
  if (!isUuid(clientId)) return { ok: false, error: 'That client could not be found.' };
  if (typeof csv !== 'string') return { ok: false, error: 'Choose a CSV file first.' };
  const tooBig = checkCsvText(csv);
  if (tooBig) return { ok: false, error: tooBig };
  let imported: number;
  try {
    const data = await gql<{ importHoldings: { imported: number } }>(IMPORT_HOLDINGS, { clientId, csv });
    imported = data.importHoldings.imported;
  } catch (err) {
    // Not a clear refusal (network, timeout, unknown): the rows may have been written, so a retry could double them.
    if (!(err instanceof GraphQLRequestError && isDefiniteImportFailure(err.code)) && !isUnauthenticated(err)) {
      return { ok: false, error: UNCERTAIN_IMPORT, uncertain: true };
    }
    return importRefusal(err);
  }
  revalidatePath('/', 'layout'); // holdings, totals and the client rail change
  return { ok: true, imported };
}

export async function createClient(_prev: FormState, form: FormData): Promise<FormState> {
  let id: string;
  try {
    const data = await gql<{ createClient: { id: string } }>(CREATE_CLIENT, {
      input: {
        name: String(form.get('name') ?? '').trim(),
        email: String(form.get('email') ?? '').trim(),
        type: String(form.get('type') ?? 'INDIVIDUAL'),
      },
    });
    id = data.createClient.id;
  } catch (err) {
    return failed(err);
  }
  revalidatePath('/', 'layout');
  redirect(`/clients/${id}`); // redirect must be outside try/catch (it works by throwing)
}

export async function saveFounderProfile(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    await gql(UPSERT_FOUNDER, {
      input: {
        clientId: String(form.get('clientId')),
        companyName: String(form.get('companyName') ?? '').trim(),
        totalShares: Number(form.get('totalShares')),
        fairValuePerShare: Number(form.get('fairValuePerShare')),
        vestingStartDate: String(form.get('vestingStartDate')),
        cliffMonths: Number(form.get('cliffMonths')),
        vestingMonths: Number(form.get('vestingMonths')),
        filed83b: form.get('filed83b') === 'on',
        companyCash: Number(form.get('companyCash')),
        monthlyBurn: Number(form.get('monthlyBurn')),
      },
    });
  } catch (err) {
    return failed(err);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}
