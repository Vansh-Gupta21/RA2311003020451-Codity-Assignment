import { useState, useEffect, useCallback } from 'react';
import {
  AreaChart, Area, LineChart, Line, PieChart, Pie, Cell,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer
} from 'recharts';
import { api } from '../api/client';
import LoadingSpinner from '../components/LoadingSpinner';

const COLORS = ['#6366f1', '#22d3ee', '#10b981', '#f59e0b', '#ec4899'];

const TYPE_LABELS: Record<string, string> = {
  email_sender: 'Email Sender',
  report_generator: 'Report Gen',
  webhook_caller: 'Webhook',
  db_backup: 'DB Backup',
  data_processor: 'Data Proc',
};

export default function MetricsPage() {
  const [summary, setSummary] = useState<any>(null);
  const [throughput, setThroughput] = useState<any[]>([]);
  const [queueMetrics, setQueueMetrics] = useState<any[]>([]);
  const [jobTypes, setJobTypes] = useState<any[]>([]);
  const [hours, setHours] = useState(24);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, t, q, jt] = await Promise.all([
        api.getMetricsSummary(),
        api.getThroughput(hours),
        api.getQueueMetrics(),
        api.getJobTypeDistribution(),
      ]);
      setSummary(s.data);
      setThroughput(t.data);
      setQueueMetrics(q.data);
      setJobTypes(jt.data.map((d: any) => ({ ...d, name: TYPE_LABELS[d.type] || d.type })));
    } finally {
      setLoading(false);
    }
  }, [hours]);

  useEffect(() => { load(); }, [load]);

  // Auto-refresh every 30s
  useEffect(() => {
    const interval = setInterval(load, 30_000);
    return () => clearInterval(interval);
  }, [load]);

  if (loading) return <LoadingSpinner text="Loading metrics..." />;

  return (
    <div className="page-content">
      <div className="flex items-center justify-between" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">Metrics & Analytics</h1>
          <p className="page-subtitle">System performance and throughput</p>
        </div>
        <div className="flex gap-3">
          <select className="select" style={{ width: 130 }} value={hours} onChange={e => setHours(Number(e.target.value))}>
            <option value={6}>Last 6 hours</option>
            <option value={24}>Last 24 hours</option>
            <option value={48}>Last 48 hours</option>
            <option value={168}>Last 7 days</option>
          </select>
          <button className="btn btn-secondary btn-sm" onClick={load}>↻</button>
        </div>
      </div>

      {/* Summary stat row */}
      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
          {[
            { label: 'Total Jobs', value: summary.total, color: '#6366f1' },
            { label: 'Success Rate', value: `${summary.successRate}%`, color: '#10b981' },
            { label: 'Error Rate', value: `${summary.errorRate}%`, color: '#ef4444' },
            { label: 'Jobs / Hour', value: summary.throughputPerHour, color: '#22d3ee' },
          ].map(s => (
            <div key={s.label} className="glass-card" style={{ padding: '16px 20px', textAlign: 'center' }}>
              <div style={{ fontSize: 28, fontWeight: 800, color: s.color }}>{s.value}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Throughput Chart */}
      <div className="glass-card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <span className="card-title">◉ Job Throughput — Completed vs Failed</span>
        </div>
        <div style={{ padding: '8px 20px 20px' }}>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={throughput} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
              <defs>
                <linearGradient id="gradCompleted" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradFailed" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="hour" tick={{ fontSize: 10 }} tickFormatter={v => v.split(' ')[1] || v} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip
                contentStyle={{ background: '#111827', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, fontSize: 12 }}
                labelStyle={{ color: '#94a3b8' }}
              />
              <Legend />
              <Area type="monotone" dataKey="completed" stroke="#10b981" fill="url(#gradCompleted)" strokeWidth={2} name="Completed" />
              <Area type="monotone" dataKey="failed" stroke="#ef4444" fill="url(#gradFailed)" strokeWidth={2} name="Failed" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Two charts side by side */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        {/* Queue depth bar chart */}
        <div className="glass-card">
          <div className="card-header">
            <span className="card-title">▤ Queue Depth</span>
          </div>
          <div style={{ padding: '8px 20px 20px' }}>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={queueMetrics} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, fontSize: 12 }} />
                <Legend />
                <Bar dataKey="queued" fill="#6366f1" name="Queued" radius={[3, 3, 0, 0]} />
                <Bar dataKey="running" fill="#22d3ee" name="Running" radius={[3, 3, 0, 0]} />
                <Bar dataKey="failed" fill="#ef4444" name="Failed" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Job type distribution pie */}
        <div className="glass-card">
          <div className="card-header">
            <span className="card-title">◎ Job Type Distribution</span>
          </div>
          <div style={{ padding: '8px 20px 20px', display: 'flex', alignItems: 'center', gap: 20 }}>
            <ResponsiveContainer width="50%" height={200}>
              <PieChart>
                <Pie data={jobTypes} cx="50%" cy="50%" outerRadius={75} dataKey="count" nameKey="name">
                  {jobTypes.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {jobTypes.map((jt, i) => (
                <div key={jt.type} className="flex items-center gap-2">
                  <div style={{ width: 10, height: 10, borderRadius: 2, background: COLORS[i % COLORS.length], flexShrink: 0 }} />
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', flex: 1 }}>{jt.name}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>{jt.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Queue comparison line chart */}
      <div className="glass-card">
        <div className="card-header">
          <span className="card-title">◉ Queue Health Overview</span>
        </div>
        <div style={{ padding: '8px 20px 20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
            {queueMetrics.map((q: any) => {
              const total = q.queued + q.running + q.completed + q.failed;
              const rate = total > 0 ? Math.round((q.completed / total) * 100) : 0;
              return (
                <div key={q.id} className="glass-card" style={{ padding: 16 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)', marginBottom: 4 }}>{q.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>{q.project}</div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: rate > 70 ? 'var(--color-success)' : rate > 40 ? 'var(--color-warning)' : 'var(--color-error)' }}>
                    {rate}%
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>success rate</div>
                  <div style={{ height: 4, background: 'var(--bg-glass)', borderRadius: 99, marginTop: 8, overflow: 'hidden' }}>
                    <div style={{
                      height: '100%', width: `${rate}%`, borderRadius: 99,
                      background: rate > 70 ? 'var(--color-success)' : rate > 40 ? 'var(--color-warning)' : 'var(--color-error)',
                    }} />
                  </div>
                  {q.isPaused && <div style={{ fontSize: 11, color: 'var(--color-warning)', marginTop: 6 }}>⏸ Paused</div>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
