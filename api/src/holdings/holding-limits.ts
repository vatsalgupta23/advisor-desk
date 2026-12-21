/** Limits for a single holding. Shared by the add-holding input and the CSV import so both validate identically. */
export const TICKER_PATTERN = /^[A-Za-z.]{1,10}$/;
export const TICKER_MESSAGE = 'ticker must be 1-10 letters, e.g. AAPL or BRK.B';
export const MAX_SHARES = 1e12;
export const MAX_COST_PER_SHARE = 1e12;

/** Weighted-average merge of a new lot into an existing position. */
export function mergeLots(
  held: { shares: number; costBasisPerShare: number },
  added: { shares: number; costBasisPerShare: number },
): { shares: number; costBasisPerShare: number } {
  const shares = held.shares + added.shares;
  return {
    shares,
    costBasisPerShare: (held.shares * held.costBasisPerShare + added.shares * added.costBasisPerShare) / shares,
  };
}

/** Plain message if a merged position would pass the limits (it would not fit the column), else null. */
export function mergedLimitError(ticker: string, merged: { shares: number; costBasisPerShare: number }): string | null {
  if (merged.shares > MAX_SHARES || merged.costBasisPerShare > MAX_COST_PER_SHARE) {
    return `${ticker}: the combined position would be too large. The limit is ${MAX_SHARES.toLocaleString('en-US')} shares.`;
  }
  return null;
}
