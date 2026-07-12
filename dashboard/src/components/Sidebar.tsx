import { NavLink, useNavigate } from 'react-router-dom';

const NAV_ITEMS = [
  { path: '/', label: 'Overview', icon: '◈', exact: true },
  { path: '/jobs', label: 'Jobs Explorer', icon: '⚡' },
  { path: '/queues', label: 'Queues', icon: '▤' },
  { path: '/scheduled', label: 'Scheduled Jobs', icon: '◷' },
  { path: '/workers', label: 'Workers', icon: '⬡' },
  { path: '/dlq', label: 'Dead Letter Queue', icon: '☠' },
  { path: '/metrics', label: 'Metrics', icon: '◉' },
];

interface SidebarProps {
  user: { name: string; email: string } | null;
}

export default function Sidebar({ user }: SidebarProps) {
  const navigate = useNavigate();

  const logout = () => {
    localStorage.removeItem('codity_token');
    localStorage.removeItem('codity_user');
    navigate('/login');
  };

  const initials = user?.name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || 'U';

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <div className="logo-icon">⚡</div>
        <span className="logo-text">Codity</span>
      </div>

      <nav className="sidebar-nav">
        <span className="nav-label">Navigation</span>
        {NAV_ITEMS.map(item => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.exact}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <span className="nav-icon">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}

        <span className="nav-label" style={{ marginTop: '8px' }}>System</span>
        <a
          href="/api/v1/docs"
          target="_blank"
          rel="noreferrer"
          className="nav-item"
        >
          <span className="nav-icon">📖</span>
          API Docs
        </a>
      </nav>

      <div className="sidebar-footer">
        <div className="user-info">
          <div className="user-avatar">{initials}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="user-name truncate">{user?.name || 'User'}</div>
            <div className="user-email truncate">{user?.email || ''}</div>
          </div>
          <button className="logout-btn" onClick={logout} title="Logout">↪</button>
        </div>
      </div>
    </aside>
  );
}
