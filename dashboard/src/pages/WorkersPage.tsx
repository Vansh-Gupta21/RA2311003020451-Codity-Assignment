import { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client';
import { useSSE } from '../hooks/useSSE';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function WorkersPage() {
  const [workers, setWorkers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.getWorkers();
      setWorkers(r.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useSSE({
    'worker.heartbeat': () => load(),
  });

  const loadDetail = async (workerId: string) => {
    const r = await api.getWorker(workerId);
    setSelected(r.data);
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="page-content">
      <div className="flex items-center justify-between" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">Workers</h1>
          <p className="page-subtitle">{workers.filter(w => w.status === 'ACTIVE').length} active · {workers.length} total</p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={load}>↻ Refresh</button>
      </div>

      <div className="flex gap-6" style={{ alignItems: 'flex-start' }}>
        {/* Worker List */}
        <div style={{ flex: 1 }}>
          {workers.length === 0 ? (
            <div className="glass-card empty-state">
              <div className="empty-icon">⬡</div>
              <div className="empty-title">No workers registered</div>
              <div className="empty-desc">Start a worker with: npm run dev:worker</div>
            </div>
          ) : (
            <div className="worker-card-grid">
              {workers.map(w => (
                <div
                  key={w.id}
                  className="glass-card"
                  style={{ padding: 20, cursor: 'pointer', borderColor: selected?.id === w.id ? 'var(--accent-primary)' : undefined }}
                  onClick={() => loadDetail(w.id)}
                >
                  <div className="flex items-center gap-3" style={{ marginBottom: 14 }}>
                    <div className={`worker-status-indicator ${w.status === 'ACTIVE' ? 'active' : 'offline'}`} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }} className="truncate">{w.hostname}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>PID {w.pid}</div>
                    </div>
                    <StatusBadge status={w.status} />
                  </div>

                  {/* Concurrency bar */}
                  <div style={{ marginBottom: 10 }}>
                    <div className="flex justify-between text-xs text-muted" style={{ marginBottom: 4 }}>
                      <span>Active Jobs</span>
                      <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>{w.activeJobs}/{w.maxConcurrency}</span>
                    </div>
                    <div style={{ height: 5, background: 'var(--bg-glass)', borderRadius: 99, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${Math.min((w.activeJobs / w.maxConcurrency) * 100, 100)}%`,
                        background: w.status === 'ACTIVE' ? 'linear-gradient(90deg, var(--accent-primary), var(--accent-cyan))' : 'var(--text-muted)',
                        borderRadius: 99,
                        transition: 'width 0.5s ease',
                      }} />
                    </div>
                  </div>

                  {/* Heartbeat info */}
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Last heartbeat: {w.lastHeartbeat ? new Date(w.lastHeartbeat).toLocaleTimeString() : 'Never'}
                  </div>
                  {w.heartbeats?.[0] && (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      Mem: {w.heartbeats[0].memoryMB?.toFixed(0)}MB
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Worker Detail Panel */}
        {selected && (
          <div className="glass-card" style={{ width: 360, flexShrink: 0, position: 'sticky', top: 0 }}>
            <div className="card-header">
              <span className="card-title">⬡ {selected.hostname}</span>
              <button className="drawer-close" onClick={() => setSelected(null)}>✕</button>
            </div>
            <div style={{ padding: '16px 20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                {[
                  ['Status', <StatusBadge status={selected.status} />],
                  ['PID', selected.pid],
                  ['Max Concurrency', selected.maxConcurrency],
                  ['Total Executions', selected._count?.executions ?? 0],
                  ['Registered', new Date(selected.createdAt).toLocaleString()],
                ].map(([k, v]) => (
                  <div key={k as string}>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>{k}</div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500 }}>{v}</div>
                  </div>
                ))}
              </div>

              {/* Heartbeat sparkline */}
              {selected.heartbeats?.length > 0 && (
                <div>
                  <div className="section-title">Heartbeat — Active Jobs (last 30)</div>
                  <div style={{
                    display: 'flex', alignItems: 'flex-end', gap: 2, height: 40,
                    background: 'var(--bg-glass)', borderRadius: 8, padding: '6px 8px'
                  }}>
                    {[...selected.heartbeats].reverse().map((hb: any, i: number) => (
                      <div key={i} style={{
                        flex: 1,
                        height: `${Math.max(4, (hb.activeJobs / selected.maxConcurrency) * 100)}%`,
                        background: 'var(--accent-cyan)',
                        borderRadius: 2,
                        opacity: 0.6 + (i / selected.heartbeats.length) * 0.4,
                        transition: 'height 0.3s ease',
                      }} title={`${hb.activeJobs} active`} />
                    ))}
                  </div>
                </div>
              )}

              {/* Recent executions */}
              {selected.executions?.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <div className="section-title">Recent Executions</div>
                  {selected.executions.map((ex: any) => (
                    <div key={ex.id} style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '8px 0', borderBottom: '1px solid var(--border-subtle)'
                    }}>
                      <StatusBadge status={ex.status} />
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)', flex: 1 }}>
                        {ex.job?.type?.replace(/_/g, ' ')}
                      </span>
                      {ex.durationMs && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ex.durationMs}ms</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
