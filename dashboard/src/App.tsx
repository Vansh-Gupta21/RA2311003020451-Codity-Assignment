import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import JobsPage from './pages/JobsPage';
import QueuesPage from './pages/QueuesPage';
import WorkersPage from './pages/WorkersPage';
import ScheduledJobsPage from './pages/ScheduledJobsPage';
import DLQPage from './pages/DLQPage';
import MetricsPage from './pages/MetricsPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const token = localStorage.getItem('codity_token');
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('codity_user');
      if (stored) setUser(JSON.parse(stored));
    } catch {}
  }, []);

  return (
    <div className="app-layout">
      <div className="glow-orb glow-orb-1" />
      <div className="glow-orb glow-orb-2" />
      <Sidebar user={user} />
      <main className="main-content" style={{ position: 'relative', zIndex: 1 }}>
        {children}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/*"
          element={
            <RequireAuth>
              <AppLayout>
                <Routes>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/jobs" element={<JobsPage />} />
                  <Route path="/queues" element={<QueuesPage />} />
                  <Route path="/workers" element={<WorkersPage />} />
                  <Route path="/scheduled" element={<ScheduledJobsPage />} />
                  <Route path="/dlq" element={<DLQPage />} />
                  <Route path="/metrics" element={<MetricsPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </AppLayout>
            </RequireAuth>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
