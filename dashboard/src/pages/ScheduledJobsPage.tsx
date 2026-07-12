import { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';

const JOB_TYPES = ['email_sender', 'report_generator', 'webhook_caller', 'db_backup', 'data_processor'];

export default function ScheduledJobsPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [queues, setQueues] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    queueId: '', name: '', type: 'email_sender',
    cronExpression: '0 * * * *', payload: '{}'
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sj, q] = await Promise.all([api.getScheduledJobs(), api.getQueues()]);
      setJobs(sj.data);
      setQueues(q.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const createJob = async () => {
    await api.createScheduledJob({ ...form, payload: JSON.parse(form.payload) });
    setShowCreate(false);
    load();
  };

  const toggle = async (id: string, isActive: boolean) => {
    await api.updateScheduledJob(id, { isActive: !isActive });
    load();
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="page-content">
      <div className="flex items-center justify-between" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">Scheduled Jobs</h1>
          <p className="page-subtitle">{jobs.length} cron schedules</p>
        </div>
        <div className="flex gap-3">
          <button className="btn btn-secondary btn-sm" onClick={load}>↻</button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}>+ Add Schedule</button>
        </div>
      </div>

      {jobs.length === 0 ? (
        <div className="glass-card empty-state" style={{ padding: 48 }}>
          <div className="empty-icon">◷</div>
          <div className="empty-title">No scheduled jobs</div>
          <div className="empty-desc">Create a cron schedule to automatically generate recurring jobs</div>
        </div>
      ) : (
        <div className="glass-card">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Queue</th>
                <th>Type</th>
                <th>Cron</th>
                <th>Last Run</th>
                <th>Jobs Spawned</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((sj: any) => (
                <tr key={sj.id}>
                  <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{sj.name}</td>
                  <td>{sj.queue?.name}</td>
                  <td>{sj.type.replace(/_/g, ' ')}</td>
                  <td>
                    <code style={{
                      fontFamily: 'var(--font-mono)', fontSize: 11,
                      background: 'var(--bg-glass)', padding: '2px 8px', borderRadius: 4,
                      color: 'var(--accent-cyan)'
                    }}>{sj.cronExpression}</code>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    {sj.lastTriggeredAt ? new Date(sj.lastTriggeredAt).toLocaleString() : 'Never'}
                  </td>
                  <td style={{ color: 'var(--accent-secondary)', fontWeight: 600 }}>
                    {sj._count?.jobs ?? 0}
                  </td>
                  <td>
                    <div
                      className={`toggle ${sj.isActive ? 'on' : ''}`}
                      onClick={() => toggle(sj.id, sj.isActive)}
                      style={{ cursor: 'pointer' }}
                    >
                      <div className="toggle-track">
                        <div className="toggle-thumb" />
                      </div>
                      <span style={{ fontSize: 12, color: sj.isActive ? 'var(--color-success)' : 'var(--text-muted)' }}>
                        {sj.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                  </td>
                  <td>
                    <button className="btn btn-danger btn-sm" onClick={async () => {
                      if (confirm(`Delete schedule "${sj.name}"?`)) {
                        await api.deleteScheduledJob(sj.id);
                        load();
                      }
                    }}>🗑</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && (
        <Modal title="Create Scheduled Job" onClose={() => setShowCreate(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={createJob}>Create</button>
            </>
          }>
          <div className="form-group">
            <label className="form-label">Schedule Name</label>
            <input className="input" placeholder="Daily Report" value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Queue</label>
            <select className="select" value={form.queueId} onChange={e => setForm(f => ({ ...f, queueId: e.target.value }))}>
              <option value="">Select queue...</option>
              {queues.map((q: any) => <option key={q.id} value={q.id}>{q.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Job Type</label>
            <select className="select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
              {JOB_TYPES.map(t => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Cron Expression</label>
            <input className="input" placeholder="0 * * * *" value={form.cronExpression}
              onChange={e => setForm(f => ({ ...f, cronExpression: e.target.value }))} />
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
              Examples: <code style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>* * * * *</code> (every min),&nbsp;
              <code style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>0 8 * * *</code> (8am daily),&nbsp;
              <code style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>0 0 * * 1</code> (Monday midnight)
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Payload (JSON)</label>
            <textarea className="textarea" value={form.payload}
              onChange={e => setForm(f => ({ ...f, payload: e.target.value }))} />
          </div>
        </Modal>
      )}
    </div>
  );
}
