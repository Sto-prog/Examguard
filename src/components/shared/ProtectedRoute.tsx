import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import type { UserRole } from '../../services/auth';

export default function ProtectedRoute({ roles }: { roles: UserRole[] }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="page-center"><div className="spinner" /><p>Loading your account…</p></div>;
  if (!user) return <Navigate to="/" replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) return <Navigate to={user.role === 'STUDENT' ? '/student/dashboard' : user.role === 'LECTURER' ? '/lecturer/dashboard' : '/admin/dashboard'} replace />;
  return <Outlet />;
}
