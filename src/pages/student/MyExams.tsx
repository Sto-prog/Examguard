import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Lock, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { examService, type ExamSummary } from '../../services/exams';
import AppShell from '../../components/shared/AppShell';

const statusLabel: Record<string, string> = {
  ONGOING: 'Ongoing',
  UPCOMING: 'Not started',
  COMPLETED: 'Completed',
  NOT_SAT: 'Not sat',
  UNDER_REVIEW: 'Under review',
  CANCELLED: 'Cancelled',
};

export default function MyExams() {
  const navigate = useNavigate();
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [error, setError] = useState('');
  const [unlockExam, setUnlockExam] = useState<ExamSummary | null>(null);
  const [passcode, setPasscode] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  useEffect(() => {
    examService.studentExams().then(setExams).catch((e: Error) => setError(e.message));
  }, []);

  function handleEnterExam(exam: ExamSummary) {
    if (exam.requiresPasscode) {
      setUnlockExam(exam);
      setPasscode('');
      setUnlockError('');
      return;
    }
    navigate(`/student/exams/${exam.id}/take`);
  }

  async function handleUnlockSubmit(e: FormEvent) {
    e.preventDefault();
    if (!unlockExam) return;
    const trimmed = passcode.trim();
    if (!trimmed) {
      setUnlockError('Enter the examination access key shared by your lecturer.');
      return;
    }
    setUnlocking(true);
    setUnlockError('');
    try {
      await examService.startAttempt(unlockExam.id, trimmed);
      const targetId = unlockExam.id;
      setUnlockExam(null);
      navigate(`/student/exams/${targetId}/take`, { state: { passcode: trimmed } });
    } catch (err) {
      setUnlockError((err as Error).message || 'Invalid examination access key.');
    } finally {
      setUnlocking(false);
    }
  }

  return (
    <AppShell title="My examinations" subtitle="Examinations scheduled for your confirmed units.">
      {error && <p className="form-error">{error}</p>}
      <section className="content-card">
        <div className="section-heading">
          <div>
            <h2>Examination timetable</h2>
            <p>{exams.length} examination(s) found</p>
          </div>
        </div>
        {exams.length ? (
          <div className="record-list">
            {exams.map((exam) => {
              const status = exam.displayStatus ?? 'UPCOMING';
              return (
                <div className="record-row" key={exam.id}>
                  <div>
                    <strong>
                      {exam.title}{' '}
                      {exam.requiresPasscode && (
                        <span
                          title="Encrypted examination — access key required"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', opacity: 0.8 }}
                        >
                          <Lock size={13} /> Passcode protected
                        </span>
                      )}
                    </strong>
                    <span>
                      {exam.unit.code} · {exam.unit.name}
                    </span>
                    <small>
                      {new Date(exam.startsAt).toLocaleString()} – {new Date(exam.endsAt).toLocaleTimeString()}
                    </small>
                  </div>
                  <span
                    className={`status-pill ${
                      status === 'ONGOING'
                        ? 'status-green'
                        : status === 'COMPLETED'
                          ? 'status-muted'
                          : status === 'UNDER_REVIEW' || status === 'CANCELLED'
                            ? 'status-red'
                            : 'status-blue'
                    }`}
                  >
                    {statusLabel[status] ?? status}
                  </span>
                  {status === 'ONGOING' ? (
                    <button
                      type="button"
                      className="small-button"
                      onClick={() => handleEnterExam(exam)}
                    >
                      {exam.requiresPasscode ? (
                        <>
                          <KeyRound size={14} /> Enter access key
                        </>
                      ) : (
                        'Start exam'
                      )}
                    </button>
                  ) : (
                    <span className="record-action-muted">{statusLabel[status]}</span>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            No examinations are currently scheduled for your confirmed units.
          </div>
        )}
      </section>

      {unlockExam && (
        <div
          className="help-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unlock-exam-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !unlocking) setUnlockExam(null);
          }}
        >
          <div className="help-modal-panel" style={{ maxWidth: 480 }}>
            <div className="help-modal-header">
              <div>
                <span className="section-kicker">
                  <Lock size={13} /> ENCRYPTED EXAMINATION ROOM
                </span>
                <h2 id="unlock-exam-title">{unlockExam.title}</h2>
                <p>
                  {unlockExam.unit.code} · {unlockExam.unit.name}
                </p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setUnlockExam(null)}
                disabled={unlocking}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form className="form-stack" onSubmit={(e) => void handleUnlockSubmit(e)} style={{ marginTop: '1rem' }}>
              <p style={{ fontSize: '0.92rem', opacity: 0.9 }}>
                Enter the unique examination access key shared by your lecturer via ExamGuard notifications or your class channel.
              </p>
              <label className="field">
                <span>Examination Access Key</span>
                <input
                  required
                  autoFocus
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value.toUpperCase())}
                  placeholder="e.g. EG-7K9M-P4X2"
                  style={{ fontFamily: 'monospace', letterSpacing: '0.1em', fontSize: '1.05rem' }}
                />
              </label>

              {unlockError && (
                <p className="form-error" role="alert">
                  {unlockError}
                </p>
              )}

              <div className="form-actions" style={{ justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setUnlockExam(null)}
                  disabled={unlocking}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-button" disabled={unlocking}>
                  <KeyRound size={15} />
                  {unlocking ? 'Verifying & decrypting…' : 'Unlock & enter exam'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
