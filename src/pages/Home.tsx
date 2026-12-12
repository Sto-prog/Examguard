import { ShieldCheck, Video, ClipboardCheck, LockKeyhole, Sparkles, Activity, BookOpenCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import RoleSelect from '../components/shared/RoleSelect';
import RotatingStudentBackground from '../components/shared/RotatingStudentBackground';

export default function Home() {
  return <main className="landing-shell">
    <RotatingStudentBackground variant="landing" />
    <header className="topbar"><Link to="/" className="brand"><span className="brand-mark"><ShieldCheck size={22} /></span>ExamGuard</Link><div className="topbar-right"><span className="topbar-caption">Institutional Examination Portal</span></div></header>
    <section className="hero-grid">
      <div className="hero-copy"><span className="eyebrow"><Sparkles size={14} /> SECURE DIGITAL EXAMINATIONS</span><h1>Examinations made <em>smarter.</em></h1><p>One intelligent workspace where students focus, lecturers coordinate and departments keep every assessment on track.</p><RoleSelect /><div className="trust-row"><span><LockKeyhole size={15} /> Secure access</span><span><ClipboardCheck size={15} /> Saved answers</span><span><Video size={15} /> Live invigilation</span></div></div>
      <div className="hero-panel"><div className="panel-glow" /><div className="panel-topline"><div className="panel-heading"><span className="live-dot" /> EXAMINATION CONTROL</div><span className="panel-live-tag">SYSTEM READY</span></div><div className="panel-stat"><strong>One platform.<br /><em>Every perspective.</em></strong><span>Academic records, examination delivery and invigilation in one connected workspace.</span></div><div className="panel-preview"><div className="panel-preview-heading"><span>Assessment overview</span><small><Activity size={13} /> Live workspace</small></div><div className="panel-preview-metrics"><div><b>01</b><span>Secure access</span></div><div><b>02</b><span>Structured papers</span></div><div><b>03</b><span>Live oversight</span></div></div><div className="panel-progress"><span /><i /></div></div><div className="panel-features"><div><ShieldCheck /><span><b>Account-based access</b><small>Verified roles and permissions</small></span></div><div><ClipboardCheck /><span><b>Structured examinations</b><small>One question at a time</small></span></div><div><Video /><span><b>Virtual invigilation</b><small>Live rooms and proctoring events</small></span></div></div></div>
    </section>
    <section className="landing-highlights"><article><span><BookOpenCheck size={20} /></span><div><b>Academics stay connected</b><small>Schools, programmes, units and teaching teams in one place.</small></div></article><article><span><ShieldCheck size={20} /></span><div><b>Integrity by design</b><small>Account verification and structured examination workflows.</small></div></article><article><span><Video size={20} /></span><div><b>Oversight in real time</b><small>Live invigilation tools designed for coordinated assessments.</small></div></article></section>
    <footer className="landing-footer">© {new Date().getFullYear()} ExamGuard · Your institution’s examination portal · Built for secure, fair assessments</footer>
  </main>;
}
