import { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client';
import LoadingSpinner from '../components/LoadingSpinner';

export default function DLQPage() {
  const [entries, setEntries] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.getDLQ({ page, limit: 20 });
      setEntries(r.data);
      setPagination(r.pagination);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const retry = async (id: string) => {
    await api.retryDLQEntry(id);
    load();
  };

  const purge = async (id: string) => {
    if (confirm('Permanently delete this job and remove from DLQ?')) {
      await api.deleteDLQEntry(id);
      load();
    }
  };

  return (
    <div className="page-content">
      <div className="flex items-center justify-between" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">Dead Letter Queue</h1>
          <p className="page-subtitle">{pagination.total} permanently failed jobs</p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={load}>↻ Refresh</button>
      </div>

      {pagination.total > 0 && (
        <div className="glass-card" style={{
          marginBottom: 16, padding: '12px 20px',
          background: 'rgba(236,72,153,0.06)',
          borderColor: 'rgba(236,72,153,0.2)',
          display: 'flex', alignItems: 'center', gap: 12,
        }}>
          <span style={{ fontSize: 20 }}>☠</span>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#ec4899' }}>
              {pagination.total} jobs have exhausted all retries
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              You can retry individual jobs or purge them permanently
            </div>
          </div>
        </div>
      )}

      {loading ? <LoadingSpinner /> : entries.length === 0 ? (
        <div className="glass-card empty-state" style={{ padding: 48 }}>
          <div className="empty-icon">✓</div>
          <div className="empty-title">Dead Letter Queue is empty</div>
          <div className="empty-desc">All jobs are healthy — no permanent failures</div>
        </div>
      ) : (
        <div className="glass-card">
          <table>
            <thead>
              <tr>
                <th>Job ID</th>
                <th>Type</th>
                <th>Queue</th>
                <th>Failure Reason</th>
                <th>Failed At</th>
                <th>Retries</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry: any) => (
                <tr key={entry.id}>
                  <td className="td-id">{entry.jobId?.slice(0, 8)}...</td>
                  <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                    {entry.job?.type?.replace(/_/g, ' ')}
                  </td>
                  <td>{entry.queueId?.slice(0, 8)}...</td>
                  <td>
                    <span style={{
                      fontSize: 12, color: 'var(--color-error)',
                      display: 'block', maxWidth: 280,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
                    }} title={entry.reason}>
                      {entry.reason}
                    </span>
                  </td>
                  <td style={{ fontSize: 12 }}>{new Date(entry.failedAt).toLocaleString()}</td>
                  <td style={{ color: 'var(--color-dlq)', fontWeight: 600 }}>
                    {entry.job?.retryCount ?? '?'}
                  </td>
                  <td>
                    <div className="flex gap-2">
                      <button className="btn btn-success btn-sm" onClick={() => retry(entry.id)}>↺ Retry</button>
                      <button className="btn btn-danger btn-sm" onClick={() => purge(entry.id)}>🗑 Purge</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pagination">
            <span className="pagination-info">Page {pagination.page} of {pagination.totalPages}</span>
            <button className="page-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹</button>
            <button className="page-btn" disabled={page >= pagination.totalPages} onClick={() => setPage(p => p + 1)}>›</button>
          </div>
        </div>
      )}
    </div>
  );
}
