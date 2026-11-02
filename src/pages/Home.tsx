import { ShieldCheck, Video, ClipboardCheck, LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';
import RoleSelect from '../components/shared/RoleSelect';

export default function Home() {
  return <main className="landing-shell">
    <header className="topbar"><Link to="/" className="brand"><span className="brand-mark"><ShieldCheck size={22} /></span>ExamGuard</Link><span className="topbar-caption">Institutional Examination Portal</span></header>
    <section className="hero-grid">
      <div className="hero-copy"><span className="eyebrow">SECURE DIGITAL EXAMINATIONS</span><h1>Examinations made <em>smarter.</em></h1><p>A central examination platform for students and lecturers, with structured papers, secure submissions and live virtual invigilation.</p><RoleSelect /><div className="trust-row"><span><LockKeyhole size={15} /> Secure access</span><span><ClipboardCheck size={15} /> Saved answers</span><span><Video size={15} /> Live invigilation</span></div></div>
      <div className="hero-panel"><div className="panel-glow" /><div className="panel-heading"><span className="live-dot" /> EXAMINATION CONTROL</div><div className="panel-stat"><strong>One platform.</strong><span>Academic records, examination delivery and invigilation in one workspace.</span></div><div className="panel-features"><div><ShieldCheck /><span><b>Account-based access</b><small>Student and lecturer roles</small></span></div><div><ClipboardCheck /><span><b>Structured examinations</b><small>One question at a time</small></span></div><div><Video /><span><b>Virtual invigilation</b><small>Live rooms and proctoring events</small></span></div></div></div>
    </section>
    <footer className="landing-footer">© {new Date().getFullYear()} ExamGuard · Your institution’s examination portal · <Link to="/admin/login">Administrator sign in</Link></footer>
  </main>;
}
