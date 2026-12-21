'use client';

import { useId, useMemo, useState } from 'react';
import type { FounderProfile } from '@/lib/queries';
import { longDate, money, price, signedMoney } from '@/lib/format';
import { monthOffsetToDate, sliderRanges, todayOffset, whatIf } from '@/lib/what-if';

const monthYear = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function signedNumber(n: number, unit: string) {
  const r = Math.round(n * 100) / 100;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r)}${unit}`;
}

function Delta({ children, value }: { children: string; value: number }) {
  return <span className={`whatif-delta ${value > 0 ? 'pos' : value < 0 ? 'neg' : ''}`}>{children}</span>;
}

/** Sliders over a founder's fair value, burn and as-of date. Nothing here is sent anywhere. */
export function WhatIfPanel({ profile, liquidValue }: { profile: FounderProfile; liquidValue: number }) {
  const ids = { fv: useId(), burn: useId(), asOf: useId() };
  const ranges = useMemo(() => sliderRanges(profile), [profile]);
  const [initialMonths] = useState(() => todayOffset(profile, new Date()));

  const [fairValue, setFairValue] = useState(profile.fairValuePerShare);
  const [burn, setBurn] = useState(profile.monthlyBurn);
  const [months, setMonths] = useState(initialMonths);

  const asOf = monthOffsetToDate(profile.vestingStartDate, months);
  const today = profile.metrics;
  const r = useMemo(
    () => whatIf(profile, liquidValue, { fairValuePerShare: fairValue, monthlyBurn: burn, asOf }),
    [profile, liquidValue, fairValue, burn, asOf],
  );

  const dVested = r.vestedValue - today.vestedValue;
  const dUnvested = r.unvestedValue - today.unvestedValue;
  const dConc = r.companyConcentrationPct - today.companyConcentrationPct;
  const runwayChange =
    r.runwayMonths === null || today.runwayMonths === null ? null : Math.round((r.runwayMonths - today.runwayMonths) * 100) / 100;

  const reset = () => {
    setFairValue(profile.fairValuePerShare);
    setBurn(profile.monthlyBurn);
    setMonths(initialMonths);
  };

  return (
    <details className="disclosure whatif" open>
      <summary>What if…</summary>
      <p className="muted">What-if only. Nothing is saved.</p>

      <div className="whatif-sliders">
        <div className="whatif-slider">
          <label htmlFor={ids.fv}>Fair value per share</label>
          <input
            id={ids.fv}
            type="range"
            min={ranges.fairValue.min}
            max={ranges.fairValue.max}
            step={ranges.fairValue.step}
            value={fairValue}
            onChange={(e) => setFairValue(Number(e.target.value))}
            aria-valuetext={`${price(fairValue)} per share`}
          />
          <p className="whatif-value">
            {price(fairValue)} <span className="muted">current {price(profile.fairValuePerShare)}</span>
          </p>
        </div>

        <div className="whatif-slider">
          <label htmlFor={ids.burn}>Company monthly burn</label>
          <input
            id={ids.burn}
            type="range"
            min={ranges.burn.min}
            max={ranges.burn.max}
            step={ranges.burn.step}
            value={burn}
            onChange={(e) => setBurn(Number(e.target.value))}
            aria-valuetext={`${money(burn)} a month`}
          />
          <p className="whatif-value">
            {money(burn)} <span className="muted">current {money(profile.monthlyBurn)}</span>
          </p>
        </div>

        <div className="whatif-slider">
          <label htmlFor={ids.asOf}>As-of date</label>
          <input
            id={ids.asOf}
            type="range"
            min={ranges.months.min}
            max={ranges.months.max}
            step={1}
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            aria-valuetext={monthYear(asOf)}
          />
          <p className="whatif-value">
            {longDate(asOf)} <span className="muted">today {longDate(monthOffsetToDate(profile.vestingStartDate, initialMonths))}</span>
          </p>
        </div>
      </div>

      <dl className="figures figures-small whatif-results">
        <div>
          <dt>Vested value</dt>
          <dd>
            {money(r.vestedValue)} <span className="muted">({r.vestedPct}%)</span>
            <Delta value={dVested}>{`${signedMoney(dVested)} from today`}</Delta>
          </dd>
        </div>
        <div>
          <dt>Still to vest</dt>
          <dd>
            {money(r.unvestedValue)}
            <Delta value={dUnvested}>{`${signedMoney(dUnvested)} from today`}</Delta>
          </dd>
        </div>
        <div>
          <dt>Company runway</dt>
          <dd>
            {r.runwayMonths === null ? 'Not burning cash' : `${r.runwayMonths} months`}
            {runwayChange !== null && <Delta value={runwayChange}>{`${signedNumber(runwayChange, ' months')} from today`}</Delta>}
          </dd>
        </div>
        <div>
          <dt>Wealth in this company</dt>
          <dd>
            {r.companyConcentrationPct}%
            <Delta value={dConc}>{`${signedNumber(dConc, ' points')} from today`}</Delta>
          </dd>
        </div>
      </dl>

      <button type="button" className="button button-secondary button-small" onClick={reset}>
        Reset
      </button>
    </details>
  );
}
