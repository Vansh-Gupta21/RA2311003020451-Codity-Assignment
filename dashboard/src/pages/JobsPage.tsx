import { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client';
import { useSSE } from '../hooks/useSSE';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';

function JobDetailDrawer({ jobId, onClose }: { jobId: string; onClose: () => void }) {
  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getJob(jobId).then(r => setJob(r.data)).finally(() => setLoading(false));
  }, [jobId]);

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <div className="drawer">
        <div className="drawer-header">
          <div>
            <h2 style={{ fontSize: 15, fontWeight: 700 }}>Job Details</h2>
            {job && <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, fontFamily: 'var(--font-mono)' }}>{job.id}</p>}
          </div>
          <button className="drawer-close" onClick={onClose}>✕</button>
        </div>
        <div className="drawer-body">
          {loading ? <LoadingSpinner /> : job ? (
            <>
              <div className="flex items-center gap-3" style={{ marginBottom: 16 }}>
                <StatusBadge status={job.status} />
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{job.type.replace(/_/g, ' ')}</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 'auto' }}>
                  Attempt {job.retryCount + 1}/{job.maxRetries + 1}
                </span>
              </div>

              <div className="glass-card" style={{ marginBottom: 16 }}>
                <div style={{ padding: '12px 16px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  {[
                    ['Queue', job.queue?.name],
                    ['Priority', job.priority],
                    ['Retry Count', job.retryCount],
                    ['Created', new Date(job.createdAt).toLocaleString()],
                    ['Run At', new Date(job.runAt).toLocaleString()],
                    ['Updated', new Date(job.updatedAt).toLocaleString()],
                  ].map(([k, v]) => (
                    <div key={k as string}>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>{k}</div>
                      <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500 }}>{String(v)}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <div className="section-title">Payload</div>
                <pre style={{
                  background: '#0a0d13', border: '1px solid var(--border-subtle)',
                  borderRadius: 8, padding: 12,
                  fontSize: 11, fontFamily: 'var(--font-mono)',
                  color: 'var(--text-secondary)', overflowX: 'auto', maxHeight: 120,
                }}>
                  {JSON.stringify(JSON.parse(job.payload || '{}'), null, 2)}
                </pre>
              </div>

              {job.executions?.length > 0 && (
                <div>
                  <div className="section-title">Execution History ({job.executions.length})</div>
                  {job.executions.map((exec: any) => (
                    <div key={exec.id} style={{
                      background: 'var(--bg-glass)', borderRadius: 10,
                      border: '1px solid var(--border-subtle)',
                      padding: 12, marginBottom: 10,
                    }}>
                      <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 600 }}>Attempt #{exec.attempt}</span>
                        <StatusBadge status={exec.status} />
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6 }}>
                        Worker: {exec.worker?.hostname} · {exec.durationMs ? `${exec.durationMs}ms` : 'In progress'}
                      </div>
                      {exec.error && (
                        <div style={{ fontSize: 11, color: 'var(--color-error)', marginBottom: 6 }}>
                          ✗ {exec.error}
                        </div>
                      )}
                      {exec.logs?.length > 0 && (
                        <div className="log-viewer" style={{ maxHeight: 150 }}>
                          {exec.logs.map((log: any, i: number) => (
                            <div key={i} className="log-line">
                              <span className="log-ts">{new Date(log.timestamp).toLocaleTimeString()}</span>
                              <span className={`log-level ${log.level}`}>{log.level}</span>
                              <span className="log-message">{log.message}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : <div className="empty-state">Job not found</div>}
        </div>
        {job && ['FAILED', 'DLQ'].includes(job.status) && (
          <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 8 }}>
            <button
              className="btn btn-success btn-sm"
              onClick={async () => {
                await api.retryJob(job.id);
                const r = await api.getJob(job.id);
                setJob(r.data);
              }}
            >
              ↺ Retry Job
            </button>
          </div>
        )}
      </div>
    </>
  );
}

const JOB_STATUSES = ['', 'QUEUED', 'SCHEDULED', 'CLAIMED', 'RUNNING', 'COMPLETED', 'FAILED', 'DLQ'];
const JOB_TYPES = ['', 'email_sender', 'report_generator', 'webhook_caller', 'db_backup', 'data_processor'];

export default function JobsPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [filters, setFilters] = useState({ status: '', type: '', page: 1 });
  const [queues, setQueues] = useState<any[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [createForm, setCreateForm] = useState({ queueId: '', type: 'email_sender', payload: '{}', priority: 5, runAt: '' });

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.getJobs({ ...filters, limit: 20 });
      setJobs(r.data);
      setPagination(r.pagination);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { loadJobs(); }, [loadJobs]);
  useEffect(() => {
    api.getQueues().then(r => setQueues(r.data)).catch(() => {});
  }, []);

  useSSE({ 'job.updated': () => loadJobs() });

  const createJob = async () => {
    try {
      await api.createJob({
        ...createForm,
        payload: JSON.parse(createForm.payload),
        runAt: createForm.runAt || undefined,
      });
      setShowCreate(false);
      loadJobs();
    } catch (err: any) {
      alert('Error: ' + err.message);
    }
  };

  return (
    <div className="page-content">
      <div className="flex items-center justify-between mb-4" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">Jobs Explorer</h1>
          <p className="page-subtitle">{pagination.total} total jobs</p>
        </div>
        <div className="flex gap-3">
          <button className="btn btn-secondary btn-sm" onClick={loadJobs}>↻</button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}>+ Create Job</button>
        </div>
      </div>

      <div className="glass-card">
        {/* Filters */}
        <div className="filters-bar">
          <select className="select" style={{ width: 140 }}
            value={filters.status}
            onChange={e => setFilters(f => ({ ...f, status: e.target.value, page: 1 }))}>
            {JOB_STATUSES.map(s => <option key={s} value={s}>{s || 'All Statuses'}</option>)}
          </select>
          <select className="select" style={{ width: 160 }}
            value={filters.type}
            onChange={e => setFilters(f => ({ ...f, type: e.target.value, page: 1 }))}>
            {JOB_TYPES.map(t => <option key={t} value={t}>{t ? t.replace(/_/g, ' ') : 'All Types'}</option>)}
          </select>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 'auto' }}>
            {pagination.total} results
          </span>
        </div>

        {/* Table */}
        <div className="table-container">
          {loading ? <LoadingSpinner /> : jobs.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">⚡</div>
              <div className="empty-title">No jobs found</div>
              <div className="empty-desc">Adjust your filters or create a new job</div>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Type</th>
                  <th>Queue</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Retries</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map(job => (
                  <tr key={job.id} style={{ cursor: 'pointer' }} onClick={() => setSelectedJobId(job.id)}>
                    <td className="td-id">{job.id.slice(0, 8)}...</td>
                    <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{job.type.replace(/_/g, ' ')}</td>
                    <td>{job.queue?.name}</td>
                    <td><StatusBadge status={job.status} /></td>
                    <td style={{ color: 'var(--accent-secondary)' }}>{job.priority}</td>
                    <td>{job.retryCount}/{job.maxRetries}</td>
                    <td style={{ fontSize: 12 }}>{new Date(job.createdAt).toLocaleString()}</td>
                    <td onClick={e => e.stopPropagation()}>
                      <div className="flex gap-2">
                        {['FAILED', 'DLQ'].includes(job.status) && (
                          <button className="btn btn-success btn-sm" onClick={() => api.retryJob(job.id).then(loadJobs)}>↺</button>
                        )}
                        <button className="btn btn-secondary btn-sm" onClick={() => setSelectedJobId(job.id)}>→</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        <div className="pagination">
          <span className="pagination-info">
            Page {pagination.page} of {pagination.totalPages} · {pagination.total} jobs
          </span>
          <button className="page-btn" disabled={pagination.page <= 1}
            onClick={() => setFilters(f => ({ ...f, page: f.page - 1 }))}>‹</button>
          <button className="page-btn" disabled={pagination.page >= pagination.totalPages}
            onClick={() => setFilters(f => ({ ...f, page: f.page + 1 }))}>›</button>
        </div>
      </div>

      {/* Job Detail Drawer */}
      {selectedJobId && (
        <JobDetailDrawer jobId={selectedJobId} onClose={() => setSelectedJobId(null)} />
      )}

      {/* Create Job Modal */}
      {showCreate && (
        <Modal
          title="Create New Job"
          onClose={() => setShowCreate(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={createJob}>Create Job</button>
            </>
          }
        >
          <div className="form-group">
            <label className="form-label">Queue</label>
            <select className="select" value={createForm.queueId} onChange={e => setCreateForm(f => ({ ...f, queueId: e.target.value }))}>
              <option value="">Select a queue...</option>
              {queues.map((q: any) => <option key={q.id} value={q.id}>{q.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Job Type</label>
            <select className="select" value={createForm.type} onChange={e => setCreateForm(f => ({ ...f, type: e.target.value }))}>
              {JOB_TYPES.slice(1).map(t => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Priority (1-10)</label>
            <input className="input" type="number" min={1} max={10} value={createForm.priority}
              onChange={e => setCreateForm(f => ({ ...f, priority: Number(e.target.value) }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Run At (leave blank for immediate)</label>
            <input className="input" type="datetime-local" value={createForm.runAt}
              onChange={e => setCreateForm(f => ({ ...f, runAt: e.target.value ? new Date(e.target.value).toISOString() : '' }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Payload (JSON)</label>
            <textarea className="textarea" value={createForm.payload}
              onChange={e => setCreateForm(f => ({ ...f, payload: e.target.value }))} />
          </div>
        </Modal>
      )}
    </div>
  );
}
