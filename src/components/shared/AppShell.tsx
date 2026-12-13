import { useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MessageSquarePlus,
  School,
  Settings,
  ShieldCheck,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import NotificationCenter from './NotificationCenter';
import { api, publicAssetUrl } from '../../services/api';
import ThemeToggle from './ThemeToggle';
import RotatingStudentBackground from './RotatingStudentBackground';

export default function AppShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isQuestionBankPage = /^\/lecturer\/units\/[^/]+\/question-bank\/?$/.test(location.pathname);
  const isCodWorkspacePage = /^\/cod\/(dashboard|performance|assignments|people)\/?$/.test(location.pathname);
  const usesScrollFadeAmbient = isQuestionBankPage || isCodWorkspacePage;
  const role = user?.role;
  const [pendingCount, setPendingCount] = useState(0);
  const [codActionCount, setCodActionCount] = useState(0);
  const [teachingUnits, setTeachingUnits] = useState<any[]>([]);
  const [unitsOpen, setUnitsOpen] = useState(true);
  const [perfMenuOpen, setPerfMenuOpen] = useState(() => location.pathname.startsWith('/cod/performance'));
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatarUrl = publicAssetUrl(user?.profilePictureUrl);

  useEffect(() => { setAvatarFailed(false); }, [user?.profilePictureUrl]);

  useEffect(() => {
    if (location.pathname.startsWith('/cod/performance')) {
      setPerfMenuOpen(true);
    }
  }, [location.pathname]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    if (role !== 'ADMIN') return;
    let active = true;
    const load = () =>
      api<{ pending: number }>('/users/admin/summary')
        .then((summary) => { if (active) setPendingCount(summary.pending); })
        .catch(() => undefined);
    void load();
    const interval = window.setInterval(() => { void load(); }, 20000);
    return () => { active = false; window.clearInterval(interval); };
  }, [role]);

  useEffect(() => {
    if (role !== 'COD') return;
    let active = true;
    const load = () =>
      api<{ schoolSummary?: { unitsFlaggedForReassignment?: number } }>('/cod/performance')
        .then((summary) => {
          if (active) setCodActionCount(summary.schoolSummary?.unitsFlaggedForReassignment ?? 0);
        })
        .catch(() => undefined);
    void load();
    const interval = window.setInterval(() => { void load(); }, 30000);
    return () => { active = false; window.clearInterval(interval); };
  }, [role]);

  useEffect(() => {
    if (role !== 'LECTURER') { setTeachingUnits([]); return; }
    let active = true;
    api<any[]>('/lecturers/me/units')
      .then((rows) => { if (active) setTeachingUnits(rows); })
      .catch(() => { if (active) setTeachingUnits([]); });
    return () => { active = false; };
  }, [role]);

  const activePerfTab = location.pathname.startsWith('/cod/performance')
    ? (searchParams.get('tab') || 'examinations')
    : '';

  const codPerformanceSubmenu = [
    {
      key: 'examinations',
      to: '/cod/performance?tab=examinations',
      label: 'Performance of examinations',
      icon: GraduationCap,
    },
    {
      key: 'allocations',
      to: '/cod/performance?tab=allocations',
      label: 'Current lecturer allocations',
      icon: Users,
    },
    {
      key: 'interventions',
      to: '/cod/performance?tab=interventions',
      label: 'Priority academic and staffing interventions',
      icon: AlertTriangle,
      badge: codActionCount,
    },
  ];

  const links = role === 'STUDENT' ? [
    { to: '/student/dashboard', label: 'Overview', icon: LayoutDashboard },
    { to: '/student/units', label: 'My units', icon: BookOpen },
    { to: '/student/exams', label: 'My examinations', icon: CalendarDays },
    { to: '/student/results', label: 'My results', icon: Trophy },
  ] : role === 'LECTURER' ? [
    { to: '/lecturer/dashboard', label: 'Overview', icon: LayoutDashboard },
    { to: '/lecturer/marking', label: 'Marking centre', icon: ClipboardCheck },
    { to: '/lecturer/invigilations', label: 'Invigilation schedule', icon: CalendarDays },
  ] : role === 'COD' ? [
    { to: '/cod/dashboard', label: 'School overview', icon: LayoutDashboard },
    { to: '/cod/assignments', label: 'Assign units', icon: UserCheck },
    { to: '/cod/people', label: 'Lecturers & reps', icon: Users },
  ] : [
    { to: '/admin/dashboard', label: 'Administration', icon: LayoutDashboard },
    { to: '/admin/users', label: 'Users', icon: Users, badge: pendingCount },
    { to: '/admin/academics', label: 'Academics', icon: School },
    { to: '/admin/support', label: 'Support inbox', icon: Inbox },
  ];

  async function logout() { await signOut(); navigate('/'); }

  return (
    <div className={`app-shell${usesScrollFadeAmbient ? ' app-shell--question-bank app-shell--scroll-fade' : ''}`}>
      <RotatingStudentBackground variant={usesScrollFadeAmbient ? 'question-bank' : 'workspace'} />
      <aside className="sidebar">
        <NavLink to="/" className="brand sidebar-brand">
          <span className="brand-mark"><ShieldCheck size={21} /></span>
          <span>ExamGuard</span>
        </NavLink>
        <div className="side-user">
          <div className="avatar">
            {avatarUrl && !avatarFailed ? (
              <img
                src={avatarUrl}
                alt="Profile"
                onLoad={() => setAvatarFailed(false)}
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              user?.fullName?.slice(0, 1).toUpperCase() ?? 'U'
            )}
          </div>
          <div>
            <strong>{user?.fullName}</strong>
            <small>{role === 'COD' ? 'Coordinator of Department' : role?.toLowerCase()}</small>
          </div>
        </div>

        <nav className="side-nav" aria-label="Main navigation">
          <span className="side-nav-label">WORKSPACE</span>

          {role === 'COD' ? (
            <>
              <NavLink
                to="/cod/dashboard"
                className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
              >
                <LayoutDashboard size={18} />
                School overview
              </NavLink>

              <div className="cod-nav-dropdown-group">
                <button
                  type="button"
                  className={`side-link cod-nav-dropdown-trigger ${location.pathname.startsWith('/cod/performance') ? 'side-link-active' : ''}`}
                  aria-expanded={perfMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setPerfMenuOpen((prev) => !prev)}
                >
                  <BarChart3 size={18} />
                  <span className="cod-nav-dropdown-label">Performance &amp; actions</span>
                  {codActionCount > 0 && (
                    <span className="nav-count">{codActionCount > 99 ? '99+' : codActionCount}</span>
                  )}
                  <ChevronDown
                    size={15}
                    className={`cod-nav-chevron ${perfMenuOpen ? 'is-open' : ''}`}
                  />
                </button>

                {perfMenuOpen && (
                  <div className="cod-nav-submenu" role="menu" aria-label="Performance and actions menu">
                    {codPerformanceSubmenu.map((item) => {
                      const isSubActive = activePerfTab === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          role="menuitem"
                          className={`cod-nav-subitem ${isSubActive ? 'is-active' : ''}`}
                          onClick={() => navigate(item.to)}
                        >
                          <item.icon size={15} />
                          <span>{item.label}</span>
                          {item.badge !== undefined && item.badge > 0 && (
                            <span className="cod-nav-subbadge">{item.badge}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <NavLink
                to="/cod/assignments"
                className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
              >
                <UserCheck size={18} />
                Assign units
              </NavLink>

              <NavLink
                to="/cod/people"
                className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
              >
                <Users size={18} />
                Lecturers &amp; reps
              </NavLink>

              <NavLink
                to="/cod/academic-quality"
                className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
              >
                <Inbox size={18} />
                Academic quality
              </NavLink>
            </>
          ) : (
            links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
              >
                <link.icon size={18} />
                {link.label}
                {'badge' in link && link.badge !== undefined && link.badge > 0 && (
                  <span className="nav-count">{link.badge > 99 ? '99+' : link.badge}</span>
                )}
              </NavLink>
            ))
          )}

          {role === 'LECTURER' && (
            <div className="side-unit-navigation">
              <div className="side-unit-heading">
                <NavLink
                  to="/lecturer/units"
                  className={({ isActive }) => `side-link side-unit-overview ${isActive ? 'side-link-active' : ''}`}
                >
                  <BookOpen size={18} />
                  Units
                </NavLink>
                <button
                  type="button"
                  className="side-unit-toggle"
                  onClick={() => setUnitsOpen((open) => !open)}
                  aria-expanded={unitsOpen}
                  aria-label="Toggle assigned units"
                >
                  <ChevronDown size={15} className={unitsOpen ? 'chevron-open' : ''} />
                </button>
              </div>
              {unitsOpen && (
                <div className="side-unit-list">
                  {teachingUnits.length ? (
                    teachingUnits.map((assignment) => {
                      const offering = assignment.programmeUnit;
                      const semesterText = String(offering.semester?.name ?? '').match(/(\d+)/)?.[1] ?? '—';
                      const label = `Y${offering.yearOfStudy}S${semesterText}`;
                      return (
                        <div className="side-unit-item" key={assignment.programmeUnitId}>
                          <span className="side-unit-badge">{label}</span>
                          <div className="side-unit-item-links">
                            <NavLink
                              to={`/lecturer/units/${assignment.programmeUnitId}/question-bank`}
                              className={({ isActive }) => `side-unit-link ${isActive ? 'is-active' : ''}`}
                              title={`${offering.unit.code} · ${offering.programme.name}`}
                            >
                              {offering.unit.code} · {offering.programme.name}
                            </NavLink>
                            <NavLink
                              to={`/lecturer/units/${assignment.programmeUnitId}/create-exam`}
                              className={({ isActive }) => `side-unit-create ${isActive ? 'is-active' : ''}`}
                            >
                              Create exam
                            </NavLink>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <small className="side-unit-empty">No COD teaching allocations yet.</small>
                  )}
                </div>
              )}
            </div>
          )}

          <span className="side-nav-label side-nav-label-account">ACCOUNT</span>
          <NavLink
            to="/feedback"
            className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
          >
            <MessageSquarePlus size={18} />
            Feedback
          </NavLink>
          <NavLink
            to="/help"
            className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
          >
            <LifeBuoy size={18} />
            Help &amp; support
          </NavLink>
          <NavLink
            to="/account/profile"
            className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
          >
            <Settings size={18} />
            Profile settings
          </NavLink>
        </nav>

        <div className="sidebar-footer-note">
          <span className="sidebar-footer-dot" />
          SECURE ACADEMIC WORKSPACE
        </div>
        <button className="logout-button" onClick={logout}>
          <LogOut size={17} />
          Sign out
        </button>
      </aside>

      <main className="main-area">
        <header className="main-header">
          <div className="main-header-title">
            <span className="main-header-eyebrow">
              EXAMGUARD <i /> {role === 'COD' ? 'COORDINATION' : role ?? 'WORKSPACE'}
            </span>
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <div className="main-header-actions">
            <NotificationCenter />
            <ThemeToggle />
          </div>
        </header>
        <div className="main-content">{children}</div>
      </main>
    </div>
  );
}
