'use client';

import { useActionState } from 'react';
import { saveFounderProfile, type FormState } from '@/app/actions';
import type { FounderProfile } from '@/lib/queries';
import { SubmitButton } from '@/components/SubmitButton';
import { useActionToast } from '@/components/toast/useActionToast';

/** Create or edit the founder details for a client. */
export function FounderForm({ clientId, profile }: { clientId: string; profile: FounderProfile | null }) {
  const [state, action] = useActionState<FormState, FormData>(saveFounderProfile, {});
  useActionToast(state, 'Founder details saved.');
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={action} className="grid-form">
      <input type="hidden" name="clientId" value={clientId} />
      <label className="span-2">
        Company name
        <input name="companyName" required defaultValue={profile?.companyName} />
      </label>
      <label>
        Founder shares
        <input name="totalShares" type="number" min="1" step="1" required defaultValue={profile?.totalShares} />
      </label>
      <label>
        Value per share (409A)
        <input name="fairValuePerShare" type="number" min="0" step="0.0001" required defaultValue={profile?.fairValuePerShare} />
      </label>
      <label>
        Vesting start
        <input name="vestingStartDate" type="date" required defaultValue={profile?.vestingStartDate ?? today} />
      </label>
      <label>
        Cliff (months)
        <input name="cliffMonths" type="number" min="0" step="1" required defaultValue={profile?.cliffMonths ?? 12} />
      </label>
      <label>
        Vesting length (months)
        <input name="vestingMonths" type="number" min="1" step="1" required defaultValue={profile?.vestingMonths ?? 48} />
      </label>
      <label>
        Company cash
        <input name="companyCash" type="number" min="0" step="1" required defaultValue={profile?.companyCash} />
      </label>
      <label>
        Monthly burn
        <input name="monthlyBurn" type="number" min="0" step="1" required defaultValue={profile?.monthlyBurn ?? 0} />
      </label>
      <label className="check span-2">
        <input name="filed83b" type="checkbox" defaultChecked={profile?.filed83b} />
        83(b) election filed
      </label>
      <div className="span-2 form-actions">
        <SubmitButton pendingLabel="Saving…">Save founder details</SubmitButton>
        <span role="status">
          {state.error && <span className="form-error">{state.error}</span>}
          {state.ok && 'Founder details saved.'}
        </span>
      </div>
    </form>
  );
}
