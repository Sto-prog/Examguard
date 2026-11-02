import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import ExamTimer from './ExamTimer';
export default function ExamLayout({ title, unit, deadline, onExpire, children, onSubmit, submitting }: { title: string; unit: string; deadline: string; onExpire: () => void; children: ReactNode; onSubmit: () => void; submitting: boolean }) {
  return <main className="exam-shell"><header className="exam-topbar"><div className="brand"><span className="brand-mark"><ShieldCheck size={20} /></span>ExamGuard</div><div><strong>{title}</strong><small>{unit}</small></div><ExamTimer deadline={deadline} onExpire={onExpire} /><button className="danger-button" onClick={onSubmit} disabled={submitting}>{submitting ? 'Submitting…' : 'Submit examination'}</button></header><div className="exam-content">{children}</div></main>;
}
