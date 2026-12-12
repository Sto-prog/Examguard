import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import type { UserRole } from '../../services/auth';

function homeForRole(role: UserRole) {
  if (role === 'STUDENT') return '/student/dashboard';
  if (role === 'LECTURER') return '/lecturer/dashboard';
  if (role === 'COD') return '/cod/dashboard';
  return '/admin/dashboard';
}

export default function ProtectedRoute({ roles }: { roles: UserRole[] }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="page-center"><div className="spinner" /><p>Loading your account…</p></div>;
  if (!user) return <Navigate to="/" replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) return <Navigate to={homeForRole(user.role)} replace />;
  return <Outlet />;
}
