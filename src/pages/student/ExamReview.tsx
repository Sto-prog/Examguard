import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  HelpCircle,
  MessageSquareText,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import { examService, type StudentExamReview } from '../../services/exams';

export default function ExamReview() {
  const { attemptId } = useParams();
  const [review, setReview] = useState<StudentExamReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'WRITTEN' | 'MISSED' | 'FULL'>('ALL');

  useEffect(() => {
    if (!attemptId) return;
    let active = true;
    setLoading(true);
    setError('');
    examService
      .studentExamReview(attemptId)
      .then((data) => {
        if (active) setReview(data);
      })
      .catch((err: Error) => {
        if (active) setError(err.message || 'Unable to load examination review.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attemptId]);

  const visibleQuestions = useMemo(() => {
    if (!review) return [];
    return review.questions.filter((q) => {
      if (filter === 'WRITTEN') return q.type === 'TEXT';
      if (filter === 'MISSED') return q.awardedMarks < q.maxMarks;
      if (filter === 'FULL') return q.maxMarks > 0 && q.awardedMarks >= q.maxMarks;
      return true;
    });
  }, [review, filter]);

  return (
    <AppShell
      title="Examination review"
      subtitle={
        review
          ? `${review.unit.code} · ${review.unit.name} — ${review.examTitle}`
          : 'Review correct answers, awarded marks and lecturer feedback.'
      }
    >
      <div className="monitor-toolbar">
        <Link className="text-link" to="/student/results">
          <ArrowLeft size={15} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
          Back to My results
        </Link>
        {review?.markedAt && (
          <span className="status-pill status-green">
            Marked {new Date(review.markedAt).toLocaleString()}
          </span>
        )}
      </div>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="results-loading">
          <span className="spinner" /> Loading your marked script…
        </div>
      ) : review ? (
        <>
          <div className="results-stats-grid">
            <article className="results-stat">
              <span className="results-stat-icon results-stat-green">
                <Award size={19} />
              </span>
              <small>Total score</small>
              <strong>
                {review.totalMarks.toFixed(2)} / {review.maximumMarks.toFixed(2)}
              </strong>
            </article>

            <article className="results-stat">
              <span className="results-stat-icon results-stat-violet">
                <ClipboardCheck size={19} />
              </span>
              <small>Percentage</small>
              <strong>{review.percentage !== null ? `${review.percentage.toFixed(1)}%` : '—'}</strong>
            </article>

            <article className="results-stat">
              <span className="results-stat-icon">
                <CheckCircle2 size={19} />
              </span>
              <small>Objective section</small>
              <strong>
                {review.breakdown.objectiveAwarded.toFixed(2)} / {review.breakdown.objectiveMax.toFixed(2)}
              </strong>
            </article>

            <article className="results-stat">
              <span className="results-stat-icon results-stat-amber">
                <FileText size={19} />
              </span>
              <small>Written section</small>
              <strong>
                {review.breakdown.writtenAwarded.toFixed(2)} / {review.breakdown.writtenMax.toFixed(2)}
              </strong>
            </article>
          </div>

          <section className="content-card">
            <div className="section-heading results-section-heading">
              <div>
                <h2>Question-by-question breakdown</h2>
                <p>
                  Submitted {review.submittedAt ? new Date(review.submittedAt).toLocaleString() : '—'}
                  {review.markedBy ? ` · Marked by ${review.markedBy}` : ''}
                </p>
              </div>
              <div className="results-filters" role="group" aria-label="Filter reviewed questions">
                <button
                  type="button"
                  className={filter === 'ALL' ? 'is-active' : ''}
                  onClick={() => setFilter('ALL')}
                >
                  All ({review.questions.length})
                </button>
                <button
                  type="button"
                  className={filter === 'WRITTEN' ? 'is-active' : ''}
                  onClick={() => setFilter('WRITTEN')}
                >
                  Written ({review.questions.filter((q) => q.type === 'TEXT').length})
                </button>
                <button
                  type="button"
                  className={filter === 'MISSED' ? 'is-active' : ''}
                  onClick={() => setFilter('MISSED')}
                >
                  Lost marks ({review.questions.filter((q) => q.awardedMarks < q.maxMarks).length})
                </button>
                <button
                  type="button"
                  className={filter === 'FULL' ? 'is-active' : ''}
                  onClick={() => setFilter('FULL')}
                >
                  Full marks ({review.questions.filter((q) => q.maxMarks > 0 && q.awardedMarks >= q.maxMarks).length})
                </button>
              </div>
            </div>

            {visibleQuestions.length === 0 ? (
              <div className="empty-state">No questions match the selected filter.</div>
            ) : (
              <div className="record-list">
                {visibleQuestions.map((question) => {
                  const fullMarks = question.maxMarks > 0 && question.awardedMarks >= question.maxMarks;
                  const partialMarks = !fullMarks && question.awardedMarks > 0;
                  const markBadgeClass = fullMarks
                    ? 'status-green'
                    : partialMarks
                      ? 'status-amber'
                      : 'status-red';

                  return (
                    <article className="marking-question" key={question.id}>
                      <div className="marking-question-heading">
                        <b>Question {question.position}</b>
                        <span>
                          {question.type === 'TEXT'
                            ? 'Written response'
                            : question.type === 'MULTIPLE_CHOICE'
                              ? 'Multiple choice'
                              : 'Single choice'}
                        </span>
                        <span className={`status-pill ${markBadgeClass}`}>
                          {question.awardedMarks.toFixed(2)} / {question.maxMarks.toFixed(2)} marks
                        </span>
                      </div>

                      <p className="marking-question-statement">{question.statement}</p>

                      {question.type === 'TEXT' ? (
                        <div className="form-stack">
                          <div className="student-response">
                            <small>Your submitted answer</small>
                            <p>{question.studentAnswerText?.trim() || 'No written response submitted.'}</p>
                          </div>

                          <div
                            className="student-response"
                            style={{
                              borderLeft: '3px solid var(--accent, #2563eb)',
                              background: 'var(--surface-elevated, rgba(37, 99, 235, 0.06))',
                            }}
                          >
                            <small>
                              <MessageSquareText
                                size={13}
                                style={{ verticalAlign: 'text-bottom', marginRight: 5 }}
                              />
                              Lecturer feedback
                            </small>
                            <p>
                              {question.feedback?.trim()
                                ? question.feedback
                                : 'No written comment was left for this response.'}
                            </p>
                          </div>

                          <small className="marked-answer-label">
                            Marking outcome: Awarded <strong>{question.awardedMarks.toFixed(2)}</strong> out of{' '}
                            <strong>{question.maxMarks.toFixed(2)}</strong> possible marks by lecturer assessment.
                          </small>
                        </div>
                      ) : (
                        <div className="form-stack">
                          <div className="record-list">
                            {question.options.map((opt) => {
                              const borderColor = opt.isCorrect
                                ? '#16a34a'
                                : opt.isSelected
                                  ? '#dc2626'
                                  : 'var(--border, rgba(148, 163, 184, 0.25))';
                              const bgColor = opt.isCorrect
                                ? 'rgba(22, 163, 74, 0.08)'
                                : opt.isSelected
                                  ? 'rgba(220, 38, 38, 0.07)'
                                  : 'transparent';

                              return (
                                <div
                                  key={opt.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '0.75rem',
                                    padding: '0.65rem 0.85rem',
                                    borderRadius: '0.6rem',
                                    border: `1px solid ${borderColor}`,
                                    background: bgColor,
                                  }}
                                >
                                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    {opt.isCorrect ? (
                                      <CheckCircle2 size={16} color="#16a34a" />
                                    ) : opt.isSelected ? (
                                      <XCircle size={16} color="#dc2626" />
                                    ) : (
                                      <HelpCircle size={16} opacity={0.45} />
                                    )}
                                    <span>{opt.text}</span>
                                  </span>

                                  <span style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                    {opt.isSelected && (
                                      <span
                                        className={`status-pill ${opt.isCorrect ? 'status-green' : 'status-red'}`}
                                      >
                                        Your choice
                                      </span>
                                    )}
                                    {opt.isCorrect && (
                                      <span className="status-pill status-green">Correct answer</span>
                                    )}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          <small className="marked-answer-label">
                            {fullMarks
                              ? `Full marks (${question.awardedMarks.toFixed(2)} / ${question.maxMarks.toFixed(2)}) awarded for selecting the exact correct option${question.type === 'MULTIPLE_CHOICE' ? 's' : ''}.`
                              : question.selectedOptionIds.length === 0
                                ? `0.00 / ${question.maxMarks.toFixed(2)} marks — no option was selected.`
                                : `${question.awardedMarks.toFixed(2)} / ${question.maxMarks.toFixed(2)} marks — selection did not match the full answer key.`}
                          </small>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : null}
    </AppShell>
  );
}
