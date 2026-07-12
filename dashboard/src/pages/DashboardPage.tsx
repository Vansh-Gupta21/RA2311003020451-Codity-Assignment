import { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client';
import { useSSE } from '../hooks/useSSE';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

interface Summary {
  total: number;
  queued: number;
  running: number;
  completed: number;
  failed: number;
  dlq: number;
  successRate: number;
  errorRate: number;
  activeWorkers: number;
  throughputPerHour: number;
}

const METRIC_CARDS = [
  { key: 'total',           label: 'Total Jobs',     icon: '⚡', color: '#6366f1', bgKey: '' },
  { key: 'running',         label: 'Running',        icon: '▶', color: '#22d3ee', bgKey: 'running' },
  { key: 'queued',          label: 'Queued',         icon: '◈', color: '#6366f1', bgKey: 'queued' },
  { key: 'completed',       label: 'Completed',      icon: '✓', color: '#10b981', bgKey: 'success' },
  { key: 'failed',          label: 'Failed',         icon: '✗', color: '#ef4444', bgKey: 'error' },
  { key: 'dlq',             label: 'Dead Letter',    icon: '☠', color: '#ec4899', bgKey: 'dlq' },
  { key: 'activeWorkers',   label: 'Active Workers', icon: '⬡', color: '#a78bfa', bgKey: '' },
  { key: 'throughputPerHour', label: 'Jobs/Hour',   icon: '◉', color: '#f59e0b', bgKey: '' },
];

export default function DashboardPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [recentJobs, setRecentJobs] = useState<any[]>([]);
  const [workers, setWorkers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [s, j, w] = await Promise.all([
        api.getMetricsSummary(),
        api.getJobs({ limit: 8 }),
        api.getWorkers(),
      ]);
      setSummary(s.data);
      setRecentJobs(j.data);
      setWorkers(w.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Live updates via SSE
  useSSE({
    'job.updated': () => load(),
    'worker.heartbeat': () => {
      api.getWorkers().then(r => setWorkers(r.data)).catch(() => {});
    },
    'metrics.update': () => {
      api.getMetricsSummary().then(r => setSummary(r.data)).catch(() => {});
    },
  });

  if (loading) return <LoadingSpinner text="Loading dashboard..." />;

  return (
    <div className="page-content">
      {/* Header */}
      <div className="flex items-center justify-between mb-4" style={{ marginBottom: 24 }}>
        <div>
          <h1 className="page-title" style={{ fontSize: 24, fontWeight: 800 }}>System Overview</h1>
          <p className="page-subtitle">Real-time job scheduler metrics</p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={load}>↻ Refresh</button>
      </div>

      {/* Metric Cards */}
      <div className="metric-grid" style={{ marginBottom: 24 }}>
        {METRIC_CARDS.map(card => {
          const val = summary ? (summary as any)[card.key] : 0;
          return (
            <div key={card.key} className="glass-card metric-card">
              <div
                className="metric-icon"
                style={{ background: `${card.color}20`, color: card.color, fontSize: 18 }}
              >
                {card.icon}
              </div>
              <div className="metric-value" style={{ color: card.color }}>{val?.toLocaleString()}</div>
              <div className="metric-label">{card.label}</div>
              {card.key === 'successRate' || card.key === 'errorRate' ? (
                <div className="metric-trend">{val}%</div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Two column layout */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Recent Jobs */}
        <div className="glass-card">
          <div className="card-header">
            <span className="card-title">⚡ Recent Jobs</span>
            <a href="/jobs" style={{ fontSize: 12, color: 'var(--accent-secondary)', textDecoration: 'none' }}>View all →</a>
          </div>
          <div style={{ overflow: 'hidden' }}>
            {recentJobs.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">⚡</div>
                <div className="empty-title">No jobs yet</div>
                <div className="empty-desc">Jobs will appear here as they are created</div>
              </div>
            ) : (
              recentJobs.map(job => (
                <div
                  key={job.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 20px',
                    borderBottom: '1px solid rgba(255,255,255,0.03)',
                    transition: 'background 0.15s',
                    cursor: 'pointer',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.03)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)', marginBottom: 2 }}>
                      {job.type.replace(/_/g, ' ')}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {job.queue?.name} · {job.id.slice(0, 8)}
                    </div>
                  </div>
                  <StatusBadge status={job.status} />
                </div>
              ))
            )}
          </div>
        </div>

        {/* Workers */}
        <div className="glass-card">
          <div className="card-header">
            <span className="card-title">⬡ Workers</span>
            <a href="/workers" style={{ fontSize: 12, color: 'var(--accent-secondary)', textDecoration: 'none' }}>View all →</a>
          </div>
          <div style={{ padding: '12px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {workers.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">⬡</div>
                <div className="empty-title">No workers running</div>
                <div className="empty-desc">Run: npm run dev:worker</div>
              </div>
            ) : (
              workers.map((w: any) => (
                <div key={w.id} style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '10px 12px',
                  background: 'var(--bg-glass)',
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                }}>
                  <div
                    className={`worker-status-indicator ${w.status === 'ACTIVE' ? 'active' : 'offline'}`}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{w.hostname}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>PID {w.pid} · {w.activeJobs}/{w.maxConcurrency} jobs</div>
                  </div>
                  <StatusBadge status={w.status} />
                </div>
              ))
            )}
          </div>

          {/* System Health */}
          <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
              <span>Success Rate</span>
              <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>{summary?.successRate ?? 0}%</span>
            </div>
            <div style={{
              height: 4, background: 'var(--bg-glass)', borderRadius: 99,
              marginTop: 6, overflow: 'hidden'
            }}>
              <div style={{
                height: '100%', borderRadius: 99,
                width: `${summary?.successRate ?? 0}%`,
                background: 'linear-gradient(90deg, var(--color-success), #34d399)',
                transition: 'width 0.5s ease',
              }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
