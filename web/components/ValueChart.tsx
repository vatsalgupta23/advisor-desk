import Link from 'next/link';
import { longDate, money, signedMoney, signedPct } from '@/lib/format';
import { chartGeometry, EMPTY_MESSAGE, RANGES, type RangeKey, type ValuePoint } from '@/lib/value-chart';

const SIZE = { width: 640, height: 260, padding: 44, left: 60 };

function summary(points: ValuePoint[]): string {
  const first = points[0];
  const last = points[points.length - 1];
  const change = last.marketValue - first.marketValue;
  const pct = first.marketValue === 0 ? '' : ` (${signedPct((change / first.marketValue) * 100)})`;
  return `Portfolio value from ${money(first.marketValue)} on ${longDate(first.date)} to ${money(last.marketValue)} on ${longDate(last.date)}, a change of ${signedMoney(change)}${pct}. Dashed line: cost basis.`;
}

export function ValueChart({ clientId, points, range }: { clientId: string; points: ValuePoint[]; range: RangeKey }) {
  const g = chartGeometry(points, SIZE);
  const { width, height, padding, left } = SIZE;

  return (
    <section aria-labelledby="value-chart-heading" className="value-chart">
      <div className="chart-head">
        <h2 id="value-chart-heading">Value over time</h2>
        <nav aria-label="Chart range" className="range-links">
          {RANGES.map((r) => (
            <Link
              key={r.key}
              href={`/clients/${encodeURIComponent(clientId)}?range=${r.key}`}
              scroll={false}
              aria-current={r.key === range ? 'true' : undefined}
              className={r.key === range ? 'range-link is-active' : 'range-link'}
            >
              {r.label}
            </Link>
          ))}
        </nav>
      </div>

      {g.empty ? (
        <p className="muted chart-empty">{EMPTY_MESSAGE}</p>
      ) : (
        <>
          <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary(points)}>
            {g.yTicks.map((t, i) => (
              <g key={i}>
                <line className="chart-grid" x1={left} x2={width - padding} y1={t.y} y2={t.y} />
                <text className="chart-label" x={left - 8} y={t.y} textAnchor="end" dominantBaseline="middle">{t.label}</text>
              </g>
            ))}
            {g.xTicks.map((t, i) => (
              <text
                key={t.label}
                className="chart-label"
                x={t.x}
                y={height - padding + 20}
                textAnchor={i === 0 ? 'start' : i === g.xTicks.length - 1 ? 'end' : 'middle'}
              >
                {t.label}
              </text>
            ))}
            <path className="chart-line chart-line-cost" d={g.costPath} />
            <path className="chart-line chart-line-value" d={g.valuePath} />
          </svg>
          <p className="chart-legend">
            <span><svg width="22" height="8" aria-hidden="true"><line className="chart-line chart-line-value" x1="1" x2="21" y1="4" y2="4" /></svg> Market value</span>
            <span><svg width="22" height="8" aria-hidden="true"><line className="chart-line chart-line-cost" x1="1" x2="21" y1="4" y2="4" /></svg> Cost basis</span>
            <span className="chart-note">Dates are UTC.</span>
          </p>
          <table className="visually-hidden">
            <caption>Portfolio value by day</caption>
            <thead>
              <tr><th scope="col">Date</th><th scope="col">Market value</th><th scope="col">Cost basis</th></tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.date}><th scope="row">{longDate(p.date)}</th><td>{money(p.marketValue)}</td><td>{money(p.costBasis)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
