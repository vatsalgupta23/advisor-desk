import type { Position } from '@/lib/queries';

/** One bar split by holding weight: the whole portfolio at a glance. */
export function AllocationStrip({ positions }: { positions: Position[] }) {
  if (positions.length === 0) return null;
  return (
    <figure className="strip">
      <div className="strip-bar" role="img" aria-label={positions.map((p) => `${p.ticker} ${p.weightPct.toFixed(0)}%`).join(', ')}>
        {positions.map((p, i) => (
          <span key={p.holdingId} className={`strip-seg seg-${i % 6}`} style={{ flexGrow: p.weightPct }} title={`${p.ticker} ${p.weightPct.toFixed(1)}%`} />
        ))}
      </div>
      <figcaption className="strip-key">
        {positions.map((p, i) => (
          <span key={p.holdingId}>
            <i className={`swatch seg-${i % 6}`} aria-hidden="true" />
            {p.ticker} {p.weightPct.toFixed(0)}%
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
