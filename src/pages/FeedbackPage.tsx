import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  Inbox,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Wrench,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import AppShell from '../components/shared/AppShell';
import { useAuth } from '../hooks/useAuth';
import {
  SUPPORT_CATEGORIES_BY_DESTINATION,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_DESTINATION_META,
  SUPPORT_STATUS_LABELS,
  supportService,
} from '../services/support';
import type {
  SupportCategory,
  SupportDestination,
  SupportTicket,
  SupportTicketPriority,
} from '../types/support';

export default function FeedbackPage() {
  const { user } = useAuth();
  const role = user?.role;

  const [destination, setDestination] = useState<SupportDestination>('EXAMGUARD_PLATFORM_SUPPORT');
  const [category, setCategory] = useState<SupportCategory>('TECHNICAL_ASSISTANCE');
  const [priority, setPriority] = useState<SupportTicketPriority>('NORMAL');
  const [examReference, setExamReference] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<SupportTicket | null>(null);

  const [history, setHistory] = useState<SupportTicket[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const rows = await supportService.listMyTickets();
      setHistory(rows);
    } catch (err: unknown) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to load your submitted feedback.');
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  function switchDestination(next: SupportDestination) {
    setDestination(next);
    const options = SUPPORT_CATEGORIES_BY_DESTINATION[next];
    const preferred =
      next === 'ACADEMIC_QUALITY_MUST'
        ? options.find((o) => o.value === 'ACADEMIC_FEEDBACK') ?? options[0]
        : options.find((o) => o.value === 'TECHNICAL_ASSISTANCE') ?? options[0];
    setCategory(preferred.value);
    setSubmitError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setSubmittedTicket(null);

    if (subject.trim().length < 5) {
      setSubmitError('Please enter a feedback summary of at least 5 characters.');
      return;
    }
    if (description.trim().length < 15) {
      setSubmitError('Please share at least 15 characters so our team can act on your feedback.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await supportService.createTicket({
        destination,
        category,
        subject: subject.trim(),
        description: description.trim(),
        priority,
        examReference: examReference.trim() || undefined,
      });
      setSubmittedTicket(created);
      setSubject('');
      setDescription('');
      setExamReference('');
      setPriority('NORMAL');
      await loadHistory();
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit feedback right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const availableCategories = SUPPORT_CATEGORIES_BY_DESTINATION[destination];

  return (
    <AppShell
      title="Feedback"
      subtitle="Share product suggestions, report examination issues, or send academic quality feedback directly to the responsible team."
    >
      <div className="help-page">
        {(role === 'ADMIN' || role === 'COD') && (
          <div className="help-breadcrumb-bar">
            <span className="help-category-pill">
              {role === 'ADMIN'
                ? 'Administrator Feedback & Support Queue'
                : 'School Academic Quality & Feedback Queue'}
            </span>
            <Link
              to={role === 'ADMIN' ? '/admin/support' : '/cod/academic-quality'}
              className="help-btn help-btn-secondary"
            >
              <Inbox size={15} />
              <span>
                {role === 'ADMIN' ? 'Open Platform Support Inbox' : 'Open School Academic Quality Inbox'}
              </span>
            </Link>
          </div>
        )}

        <section className="content-card form-stack">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                <MessageSquarePlus size={13} /> DIRECT FEEDBACK CHANNEL
              </span>
              <h2>Submit feedback</h2>
              <p>
                Route technical or interface feedback to ExamGuard Platform Support, or academic and examination feedback to Academic Quality at MUST.
              </p>
            </div>
          </div>

          <div className="help-dest-grid" role="radiogroup" aria-label="Feedback destination">
            <button
              type="button"
              role="radio"
              aria-checked={destination === 'EXAMGUARD_PLATFORM_SUPPORT'}
              className={`help-dest-card ${destination === 'EXAMGUARD_PLATFORM_SUPPORT' ? 'is-selected' : ''}`}
              onClick={() => switchDestination('EXAMGUARD_PLATFORM_SUPPORT')}
            >
              <div className="help-dest-card-head">
                <Wrench size={18} />
                <strong>{SUPPORT_DESTINATION_META.EXAMGUARD_PLATFORM_SUPPORT.label}</strong>
              </div>
              <p>{SUPPORT_DESTINATION_META.EXAMGUARD_PLATFORM_SUPPORT.description}</p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={destination === 'ACADEMIC_QUALITY_MUST'}
              className={`help-dest-card ${destination === 'ACADEMIC_QUALITY_MUST' ? 'is-selected' : ''}`}
              onClick={() => switchDestination('ACADEMIC_QUALITY_MUST')}
            >
              <div className="help-dest-card-head">
                <GraduationCap size={18} />
                <strong>{SUPPORT_DESTINATION_META.ACADEMIC_QUALITY_MUST.label}</strong>
              </div>
              <p>{SUPPORT_DESTINATION_META.ACADEMIC_QUALITY_MUST.description}</p>
            </button>
          </div>

          {submitError && (
            <div className="help-alert help-alert-error" role="alert">
              <AlertCircle size={17} />
              <span>{submitError}</span>
            </div>
          )}

          {submittedTicket && (
            <div className="form-success" role="status">
              <CheckCircle2 size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Feedback recorded under reference <strong>{submittedTicket.referenceNumber}</strong>.{' '}
              <Link to={`/help/tickets/${submittedTicket.id}`} className="text-link">
                View conversation thread →
              </Link>
            </div>
          )}

          <form className="form-stack" onSubmit={(e) => void handleSubmit(e)}>
            <div className="form-row">
              <label className="field">
                <span>Feedback category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportCategory)}
                >
                  {availableCategories.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Priority</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                >
                  <option value="LOW">Low — General suggestion</option>
                  <option value="NORMAL">Normal — Standard feedback</option>
                  <option value="HIGH">High — Needs prompt attention</option>
                  <option value="URGENT">Urgent — Blocking active exam workflow</option>
                </select>
              </label>
            </div>

            <div className="form-row">
              <label className="field">
                <span>Subject</span>
                <input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Suggestion for exam review clarity or proctoring flow"
                />
              </label>

              <label className="field">
                <span>Unit / Examination reference (optional)</span>
                <input
                  value={examReference}
                  onChange={(e) => setExamReference(e.target.value)}
                  placeholder="e.g. CCF 3301 CAT 1"
                />
              </label>
            </div>

            <label className="field">
              <span>Your feedback</span>
              <textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what worked well, what could be improved, or any issue you encountered..."
              />
            </label>

            <div>
              <button type="submit" className="primary-button" disabled={submitting}>
                <Send size={16} />
                {submitting ? 'Submitting feedback…' : 'Send feedback'}
              </button>
            </div>
          </form>
        </section>

        <section className="content-card">
          <div className="section-heading">
            <div>
              <h2>Your submitted feedback &amp; responses</h2>
              <p>Track status updates and replies from administrators or your Coordinator of Department.</p>
            </div>
            <button
              type="button"
              className="help-btn help-btn-secondary"
              onClick={() => void loadHistory()}
              disabled={loadingHistory}
            >
              <RefreshCw size={15} className={loadingHistory ? 'help-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>

          {historyError && (
            <div className="help-alert help-alert-error" role="alert">
              <AlertCircle size={17} />
              <span>{historyError}</span>
            </div>
          )}

          {loadingHistory ? (
            <div className="empty-state">Loading your feedback history…</div>
          ) : history.length === 0 ? (
            <div className="empty-state">
              You have not submitted any feedback yet. Use the form above to share your thoughts.
            </div>
          ) : (
            <div className="help-ticket-list">
              {history.map((item) => (
                <Link
                  key={item.id}
                  to={`/help/tickets/${item.id}`}
                  className="help-ticket-row-card"
                >
                  <div className="help-ticket-row-main">
                    <div className="help-ticket-badges">
                      <span className="help-ticket-ref">{item.referenceNumber}</span>
                      <span className={`help-dest-badge dest-${item.destination.toLowerCase()}`}>
                        {SUPPORT_DESTINATION_META[item.destination].label}
                      </span>
                      <span className="help-category-pill">
                        {SUPPORT_CATEGORY_LABELS[item.category]}
                      </span>
                    </div>
                    <h4>{item.subject}</h4>
                    <p>{item.description}</p>
                  </div>

                  <div className="help-ticket-row-side">
                    <span className={`help-status-badge status-${item.status.toLowerCase()}`}>
                      {SUPPORT_STATUS_LABELS[item.status]}
                    </span>
                    <small>Updated {new Date(item.updatedAt).toLocaleString()}</small>
                    <span className="help-read-link">
                      View thread ({item._count?.messages ?? 1}) <ArrowRight size={14} />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
