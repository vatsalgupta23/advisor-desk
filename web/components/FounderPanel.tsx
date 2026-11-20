import type { FounderProfile } from '@/lib/queries';
import { count, longDate, money, price } from '@/lib/format';
import { AlertBadge } from './AlertBadge';

/** The startup-founder view: equity vesting, the company's runway, and concentration risk. */
export function FounderPanel({ profile }: { profile: FounderProfile }) {
  const m = profile.metrics;
  const cliffPct = (profile.cliffMonths / profile.vestingMonths) * 100;

  return (
    <section aria-labelledby="founder-heading" className="founder">
      <h2 id="founder-heading">{profile.companyName}</h2>
      <p className="muted">
        {count(profile.totalShares)} founder shares at {price(profile.fairValuePerShare)} per share (latest 409A valuation).
        83(b) election {profile.filed83b ? 'on file' : 'not on file'}.
      </p>

      {m.alerts.length > 0 && (
        <ul className="attention">
          {m.alerts.map((a, i) => (
            <li key={i}>
              <AlertBadge level={a.level} />
              <span>{a.message}</span>
            </li>
          ))}
        </ul>
      )}

      <figure className="vesting">
        <div
          className="vesting-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={m.vestedPct}
          aria-label={`${m.vestedPct}% vested`}
        >
          <span className="vesting-fill" style={{ width: `${m.vestedPct}%` }} />
          <span className="vesting-cliff" style={{ left: `${cliffPct}%` }} />
        </div>
        <figcaption className="vesting-dates">
          <span>Started {longDate(profile.vestingStartDate)}</span>
          <span style={{ left: `${cliffPct}%` }} className="vesting-cliff-label">Cliff {longDate(m.cliffDate)}</span>
          <span>Fully vested {longDate(m.fullyVestedDate)}</span>
        </figcaption>
      </figure>

      <dl className="figures figures-small">
        <div>
          <dt>Vested</dt>
          <dd>{money(m.vestedValue)} <span className="dd-sub">{m.vestedPct}%</span></dd>
        </div>
        <div>
          <dt>Still to vest</dt>
          <dd>{money(m.unvestedValue)}</dd>
        </div>
        <div>
          <dt>Company runway</dt>
          <dd>{m.runwayMonths === null ? 'Not burning cash' : `${m.runwayMonths} months`}</dd>
        </div>
        <div>
          <dt>Wealth in this company</dt>
          <dd>{Math.round(m.companyConcentrationPct)}%</dd>
        </div>
      </dl>
      <p className="muted small">
        Runway = {money(profile.companyCash)} cash ÷ {money(profile.monthlyBurn)} monthly burn. Private-company values are estimates and can&apos;t be sold freely.
      </p>
    </section>
  );
}
