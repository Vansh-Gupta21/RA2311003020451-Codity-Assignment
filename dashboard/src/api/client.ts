const API_BASE = '/api/v1';

function getToken(): string | null {
  return localStorage.getItem('codity_token');
}

interface ApiOptions {
  method?: string;
  body?: unknown;
  params?: Record<string, string | number | undefined>;
}

async function request<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = 'GET', body, params } = options;

  let url = `${API_BASE}${path}`;
  if (params) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const s = qs.toString();
    if (s) url += `?${s}`;
  }

  const token = getToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return undefined as T;

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `HTTP ${res.status}`);
  }
  return data;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<any>('/auth/login', { method: 'POST', body: { email, password } }),
  register: (data: any) =>
    request<any>('/auth/register', { method: 'POST', body: data }),
  me: () => request<any>('/auth/me'),

  // Orgs
  getOrgs: () => request<any>('/orgs'),
  createOrg: (name: string) => request<any>('/orgs', { method: 'POST', body: { name } }),

  // Projects
  getProjects: (orgId?: string) => request<any>('/projects', { params: { orgId } }),
  createProject: (data: any) => request<any>('/projects', { method: 'POST', body: data }),
  getProject: (id: string) => request<any>(`/projects/${id}`),

  // Queues
  getQueues: (projectId?: string) => request<any>('/queues', { params: { projectId } }),
  createQueue: (data: any) => request<any>('/queues', { method: 'POST', body: data }),
  getQueue: (id: string) => request<any>(`/queues/${id}`),
  updateQueue: (id: string, data: any) => request<any>(`/queues/${id}`, { method: 'PATCH', body: data }),
  deleteQueue: (id: string) => request<any>(`/queues/${id}`, { method: 'DELETE' }),

  // Jobs
  getJobs: (params?: any) => request<any>('/jobs', { params }),
  createJob: (data: any) => request<any>('/jobs', { method: 'POST', body: data }),
  createBatchJobs: (data: any) => request<any>('/jobs/batch', { method: 'POST', body: data }),
  getJob: (id: string) => request<any>(`/jobs/${id}`),
  getJobExecutions: (id: string) => request<any>(`/jobs/${id}/executions`),
  retryJob: (id: string) => request<any>(`/jobs/${id}/retry`, { method: 'POST' }),
  deleteJob: (id: string) => request<any>(`/jobs/${id}`, { method: 'DELETE' }),

  // Workers
  getWorkers: () => request<any>('/workers'),
  getWorker: (id: string) => request<any>(`/workers/${id}`),

  // Metrics
  getMetricsSummary: () => request<any>('/metrics/summary'),
  getThroughput: (hours?: number) => request<any>('/metrics/throughput', { params: { hours } }),
  getQueueMetrics: () => request<any>('/metrics/queues'),
  getJobTypeDistribution: () => request<any>('/metrics/job-types'),

  // Scheduled Jobs
  getScheduledJobs: (queueId?: string) => request<any>('/scheduled-jobs', { params: { queueId } }),
  createScheduledJob: (data: any) => request<any>('/scheduled-jobs', { method: 'POST', body: data }),
  updateScheduledJob: (id: string, data: any) => request<any>(`/scheduled-jobs/${id}`, { method: 'PATCH', body: data }),
  deleteScheduledJob: (id: string) => request<any>(`/scheduled-jobs/${id}`, { method: 'DELETE' }),

  // DLQ
  getDLQ: (params?: any) => request<any>('/dlq', { params }),
  retryDLQEntry: (id: string) => request<any>(`/dlq/${id}/retry`, { method: 'POST' }),
  deleteDLQEntry: (id: string) => request<any>(`/dlq/${id}`, { method: 'DELETE' }),
};

export { getToken };
