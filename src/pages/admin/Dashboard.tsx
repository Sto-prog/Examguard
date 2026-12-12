import { Link } from 'react-router-dom';
import { BookOpen, Users } from 'lucide-react';
import AppShell from '../../components/shared/AppShell';

export default function AdminDashboard() {
  return <AppShell title="Institution administration" subtitle="Manage user access and the institutional academic catalogue.">
    <div className="admin-landing-grid">
      <Link to="/admin/users" className="admin-landing-card"><span><Users size={26} /></span><h2>User management</h2><p>Review pending student, COD and lecturer applications, manage approvals and view rejection reasons.</p><b>Manage users →</b></Link>
      <Link to="/admin/academics" className="admin-landing-card"><span><BookOpen size={26} /></span><h2>Academic setup</h2><p>Create schools, programmes and units, then map units to programmes and years of study.</p><b>Manage academics →</b></Link>
    </div>
  </AppShell>;
}
