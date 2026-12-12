import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import ExamTimer from './ExamTimer';
import ExamSecurityGuard from './ExamSecurityGuard';
import { useAuth } from '../../hooks/useAuth';

export default function ExamLayout({
  title,
  unit,
  deadline,
  onExpire,
  children,
  onSubmit,
  submitting,
  attemptId,
}: {
  title: string;
  unit: string;
  deadline: string;
  onExpire: () => void;
  children: ReactNode;
  onSubmit: () => void;
  submitting: boolean;
  attemptId: string;
}) {
  const { user } = useAuth();
  const watermark = `${user?.fullName ?? 'Exam candidate'} · ${user?.student?.registrationNumber ?? user?.email ?? 'CONFIDENTIAL'} · EXAMGUARD`;
  return <main className="exam-shell">
    <ExamSecurityGuard attemptId={attemptId} />
    <div className="exam-watermark" aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => <span key={index}>{watermark}</span>)}
    </div>
    <header className="exam-topbar">
      <div className="brand"><span className="brand-mark"><ShieldCheck size={20} /></span>ExamGuard</div>
      <div><strong>{title}</strong><small>{unit}</small></div>
      <ExamTimer deadline={deadline} onExpire={onExpire} />
      <button className="danger-button" onClick={onSubmit} disabled={submitting}>{submitting ? 'Submitting…' : 'Submit examination'}</button>
    </header>
    <div className="exam-content">{children}</div>
  </main>;
}
