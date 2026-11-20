'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { gql, GraphQLRequestError } from '@/lib/graphql';
import { ADD_HOLDING, CREATE_CLIENT, REMOVE_HOLDING, UPSERT_FOUNDER } from '@/lib/queries';

/**
 * Server Actions: functions the browser can call from a <form>, but which run on the server.
 * Each one calls a GraphQL mutation, then tells Next.js to re-render the affected pages.
 */

export interface FormState {
  error?: string;
  ok?: boolean;
}

const errorMessage = (err: unknown) =>
  err instanceof GraphQLRequestError ? err.message : 'Something went wrong. Please try again.';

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
    return { error: errorMessage(err) };
  }
  revalidatePath('/', 'layout'); // refreshes the client rail totals too
  return { ok: true };
}

export async function removeHolding(form: FormData): Promise<void> {
  await gql(REMOVE_HOLDING, { id: String(form.get('holdingId')) });
  revalidatePath('/', 'layout');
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
    return { error: errorMessage(err) };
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
    return { error: errorMessage(err) };
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}
