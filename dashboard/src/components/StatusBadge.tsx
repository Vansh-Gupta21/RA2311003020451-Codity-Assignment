type Status =
  | 'QUEUED' | 'SCHEDULED' | 'CLAIMED'
  | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'DLQ'
  | 'ACTIVE' | 'OFFLINE' | 'DRAINING';

const STATUS_CONFIG: Record<Status, { label: string; className: string; dot: boolean }> = {
  QUEUED:    { label: 'Queued',    className: 'queued',    dot: true },
  SCHEDULED: { label: 'Scheduled', className: 'scheduled', dot: false },
  CLAIMED:   { label: 'Claimed',   className: 'claimed',   dot: false },
  RUNNING:   { label: 'Running',   className: 'running',   dot: true },
  COMPLETED: { label: 'Done',      className: 'completed', dot: true },
  FAILED:    { label: 'Failed',    className: 'failed',    dot: true },
  DLQ:       { label: 'DLQ',       className: 'dlq',       dot: true },
  ACTIVE:    { label: 'Active',    className: 'active',    dot: false },
  OFFLINE:   { label: 'Offline',   className: 'offline',   dot: false },
  DRAINING:  { label: 'Draining',  className: 'draining',  dot: false },
};

export default function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status as Status] || { label: status, className: 'queued', dot: false };
  return (
    <span className={`badge ${cfg.className}`}>
      {cfg.dot && <span className="dot" />}
      {cfg.label}
    </span>
  );
}
