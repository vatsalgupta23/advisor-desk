import type { AlertLevel } from '@/lib/queries';

const LABEL: Record<AlertLevel, string> = { CRITICAL: 'Act now', WARNING: 'Review', INFO: 'Note' };

export function AlertBadge({ level }: { level: AlertLevel }) {
  return <span className={`badge badge-${level.toLowerCase()}`}>{LABEL[level]}</span>;
}
