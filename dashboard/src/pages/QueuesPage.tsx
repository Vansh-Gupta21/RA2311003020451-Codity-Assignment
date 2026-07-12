import { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';

export default function QueuesPage() {
  const [queues, setQueues] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editQueue, setEditQueue] = useState<any | null>(null);
  const [createForm, setCreateForm] = useState({
    name: '', projectId: '', priority: 5, concurrencyLimit: 5,
    retryType: 'EXPONENTIAL', maxRetries: 3, baseDelaySeconds: 10,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [q, p] = await Promise.all([api.getQueues(), api.getProjects()]);
      setQueues(q.data);
      setProjects(p.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const createQueue = async () => {
    await api.createQueue({
      name: createForm.name,
      projectId: createForm.projectId,
      priority: createForm.priority,
      concurrencyLimit: createForm.concurrencyLimit,
      retryPolicy: {
        type: createForm.retryType,
        maxRetries: createForm.maxRetries,
        baseDelaySeconds: createForm.baseDelaySeconds,
        backoffFactor: 2,
        maxDelaySeconds: 3600,
      },
    });
    setShowCreate(false);
    load();
  };

  const togglePause = async (queue: any) => {
    await api.updateQueue(queue.id, { isPaused: !queue.isPaused });
    load();
  };

  return (
    <div className="page-content">
      <div className="flex items-center justify-between" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">Queues</h1>
          <p className="page-subtitle">{queues.length} configured queues</p>
        </div>
        <div className="flex gap-3">
          <button className="btn btn-secondary btn-sm" onClick={load}>↻</button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}>+ Create Queue</button>
        </div>
      </div>

      {loading ? <LoadingSpinner /> : queues.length === 0 ? (
        <div className="empty-state glass-card" style={{ padding: 48 }}>
          <div className="empty-icon">▤</div>
          <div className="empty-title">No queues yet</div>
          <div className="empty-desc">Create your first queue to start processing jobs</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {queues.map(queue => (
            <div key={queue.id} className="glass-card" style={{ overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16 }}>
                {/* Queue name and project */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="flex items-center gap-3">
                    <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>{queue.name}</span>
                    {queue.isPaused && <span className="badge scheduled">⏸ Paused</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {queue.project?.name} · Priority {queue.priority} · Max {queue.concurrencyLimit} concurrent
                    {queue.retryPolicy && ` · ${queue.retryPolicy.type} retry`}
                  </div>
                </div>

                {/* Stats */}
                <div className="flex gap-4" style={{ fontSize: 12, textAlign: 'center' }}>
                  {[
                    ['Queued', queue.stats?.queued, 'var(--color-queued)'],
                    ['Running', queue.stats?.running, 'var(--color-running)'],
                    ['Done', queue.stats?.completed, 'var(--color-success)'],
                    ['Failed', queue.stats?.failed, 'var(--color-error)'],
                    ['DLQ', queue.stats?.dlq, 'var(--color-dlq)'],
                  ].map(([label, val, color]) => (
                    <div key={label as string} style={{ minWidth: 40 }}>
                      <div style={{ fontSize: 18, fontWeight: 700, color: color as string }}>{val ?? 0}</div>
                      <div style={{ color: 'var(--text-muted)' }}>{label}</div>
                    </div>
                  ))}
                </div>

                {/* Actions */}
                <div className="flex gap-2">
                  <button
                    className={`btn btn-sm ${queue.isPaused ? 'btn-success' : 'btn-secondary'}`}
                    onClick={() => togglePause(queue)}
                  >
                    {queue.isPaused ? '▶ Resume' : '⏸ Pause'}
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditQueue(queue)}
                  >⚙</button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={async () => {
                      if (confirm(`Delete queue "${queue.name}"? All jobs will be deleted.`)) {
                        await api.deleteQueue(queue.id);
                        load();
                      }
                    }}
                  >🗑</button>
                </div>
              </div>

              {/* Progress bar */}
              {queue.stats && (
                <div style={{ height: 3, background: 'var(--border-subtle)', display: 'flex', overflow: 'hidden' }}>
                  {(() => {
                    const total = queue.stats.queued + queue.stats.running + queue.stats.completed + queue.stats.failed + queue.stats.dlq;
                    if (!total) return null;
                    return [
                      { val: queue.stats.completed, color: 'var(--color-success)' },
                      { val: queue.stats.running, color: 'var(--color-running)' },
                      { val: queue.stats.queued, color: 'var(--color-queued)' },
                      { val: queue.stats.failed, color: 'var(--color-error)' },
                      { val: queue.stats.dlq, color: 'var(--color-dlq)' },
                    ].map((s, i) => s.val > 0 ? (
                      <div key={i} style={{ width: `${(s.val / total) * 100}%`, background: s.color, transition: 'width 0.5s ease' }} />
                    ) : null);
                  })()}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Queue Modal */}
      {showCreate && (
        <Modal title="Create Queue" onClose={() => setShowCreate(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={createQueue}>Create</button>
            </>
          }>
          <div className="form-group">
            <label className="form-label">Queue Name</label>
            <input className="input" placeholder="e.g. emails" value={createForm.name}
              onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Project</label>
            <select className="select" value={createForm.projectId}
              onChange={e => setCreateForm(f => ({ ...f, projectId: e.target.value }))}>
              <option value="">Select project...</option>
              {projects.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Priority (1-10)</label>
              <input className="input" type="number" min={1} max={10} value={createForm.priority}
                onChange={e => setCreateForm(f => ({ ...f, priority: Number(e.target.value) }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Concurrency Limit</label>
              <input className="input" type="number" min={1} max={50} value={createForm.concurrencyLimit}
                onChange={e => setCreateForm(f => ({ ...f, concurrencyLimit: Number(e.target.value) }))} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Retry Strategy</label>
            <select className="select" value={createForm.retryType}
              onChange={e => setCreateForm(f => ({ ...f, retryType: e.target.value }))}>
              <option value="EXPONENTIAL">Exponential Backoff</option>
              <option value="LINEAR">Linear Backoff</option>
              <option value="FIXED">Fixed Delay</option>
            </select>
          </div>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Max Retries</label>
              <input className="input" type="number" min={0} max={20} value={createForm.maxRetries}
                onChange={e => setCreateForm(f => ({ ...f, maxRetries: Number(e.target.value) }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Base Delay (seconds)</label>
              <input className="input" type="number" min={1} value={createForm.baseDelaySeconds}
                onChange={e => setCreateForm(f => ({ ...f, baseDelaySeconds: Number(e.target.value) }))} />
            </div>
          </div>
        </Modal>
      )}

      {/* Edit Queue Modal */}
      {editQueue && (
        <Modal title={`Edit Queue: ${editQueue.name}`} onClose={() => setEditQueue(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setEditQueue(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={async () => {
                await api.updateQueue(editQueue.id, { priority: editQueue.priority, concurrencyLimit: editQueue.concurrencyLimit });
                setEditQueue(null);
                load();
              }}>Save</button>
            </>
          }>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Priority</label>
              <input className="input" type="number" min={1} max={10} value={editQueue.priority}
                onChange={e => setEditQueue((q: any) => ({ ...q, priority: Number(e.target.value) }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Concurrency Limit</label>
              <input className="input" type="number" min={1} max={50} value={editQueue.concurrencyLimit}
                onChange={e => setEditQueue((q: any) => ({ ...q, concurrencyLimit: Number(e.target.value) }))} />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
