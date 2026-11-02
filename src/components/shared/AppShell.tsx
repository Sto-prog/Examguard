import { BookOpen, CalendarDays, LayoutDashboard, LogOut, ShieldCheck, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';

export default function AppShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { user, signOut } = useAuth(); const navigate = useNavigate();
  const role = user?.role;
  const links = role === 'STUDENT' ? [
    { to: '/student/dashboard', label: 'Overview', icon: LayoutDashboard }, { to: '/student/units', label: 'My units', icon: BookOpen }, { to: '/student/exams', label: 'My examinations', icon: CalendarDays },
  ] : role === 'LECTURER' ? [
    { to: '/lecturer/dashboard', label: 'Overview', icon: LayoutDashboard }, { to: '/lecturer/invigilations', label: 'Invigilation schedule', icon: CalendarDays }, { to: '/lecturer/upload-exam', label: 'Create examination', icon: BookOpen },
  ] : [
    { to: '/admin/dashboard', label: 'Administration', icon: LayoutDashboard },
  ];
  async function logout() { await signOut(); navigate('/'); }
  return <div className="app-shell"><aside className="sidebar"><NavLink to="/" className="brand sidebar-brand"><span className="brand-mark"><ShieldCheck size={21} /></span>ExamGuard</NavLink><div className="side-user"><div className="avatar">{user?.fullName?.slice(0, 1).toUpperCase() ?? 'U'}</div><div><strong>{user?.fullName}</strong><small>{role?.toLowerCase()}</small></div></div><nav className="side-nav">{links.map((link) => <NavLink key={link.to} to={link.to} className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}><link.icon size={18} />{link.label}</NavLink>)}{role === 'ADMIN' && <NavLink to="/admin/dashboard" className="side-link"><Users size={18} />Users & academics</NavLink>}</nav><button className="logout-button" onClick={logout}><LogOut size={17} />Sign out</button></aside><main className="main-area"><header className="main-header"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div><span className="header-role">{role}</span></header><div className="main-content">{children}</div></main></div>;
}
