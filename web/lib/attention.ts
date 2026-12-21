import { longDate } from './format';
import type { AlertLevel, ClientListItem } from './queries';

/** Rules for the "needs attention" list on the overview. */
export const CONCENTRATION_LIMIT_PCT = 25; // one company above this share of a portfolio gets flagged

export const DRIFT_LIMIT_PCT = 5; // points away from the target allocation before a client is flagged

export interface AttentionItem {
  clientId: string;
  clientName: string;
  level: AlertLevel;
  message: string;
}

const RANK: Record<AlertLevel, number> = { CRITICAL: 0, WARNING: 1, INFO: 2 };

export function attentionItems(clients: ClientListItem[]): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const c of clients) {
    for (const a of c.founderProfile?.metrics.alerts ?? []) {
      items.push({ clientId: c.id, clientName: c.name, ...a });
    }
    const stock = c.portfolio.largestStock;
    if (stock && stock.weightPct >= CONCENTRATION_LIMIT_PCT) {
      items.push({
        clientId: c.id,
        clientName: c.name,
        level: 'WARNING',
        message: `${stock.weightPct.toFixed(0)}% of the portfolio is in one company (${stock.ticker}).`,
      });
    }
    if (c.rebalance && c.rebalance.maxDriftPct >= DRIFT_LIMIT_PCT) {
      items.push({
        clientId: c.id,
        clientName: c.name,
        level: 'WARNING',
        message: `Portfolio is ${Math.round(c.rebalance.maxDriftPct)} points away from its target allocation.`,
      });
    }
    const overdue = [...(c.overdueTasks ?? [])].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    if (overdue.length > 0) {
      const first = overdue[0];
      const more = overdue.length > 1 ? ` (+${overdue.length - 1} more)` : '';
      items.push({
        clientId: c.id,
        clientName: c.name,
        level: 'WARNING',
        message: `Follow-up overdue since ${longDate(first.dueDate)}: ${first.title}${more}`,
      });
    }
  }
  return items.sort((a, b) => RANK[a.level] - RANK[b.level]);
}
