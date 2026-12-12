import { ArrowRight, GraduationCap, Presentation, School } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function RoleSelect() {
  return <div className="role-grid role-grid-three">
    <Link className="role-card" to="/student/login"><span className="role-icon"><GraduationCap size={30} /></span><span><strong>Student</strong><small>Access registered units and examinations.</small></span><ArrowRight size={20} /></Link>
    <Link className="role-card" to="/lecturer/login"><span className="role-icon role-icon-green"><Presentation size={30} /></span><span><strong>Lecturer</strong><small>Manage examination papers and invigilation.</small></span><ArrowRight size={20} /></Link>
    <Link className="role-card" to="/cod/login"><span className="role-icon role-icon-violet"><School size={30} /></span><span><strong>COD</strong><small>Coordinate programmes, units and lecturers.</small></span><ArrowRight size={20} /></Link>
  </div>;
}
