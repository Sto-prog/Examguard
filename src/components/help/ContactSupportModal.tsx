import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  Send,
  Wrench,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  SUPPORT_CATEGORIES_BY_DESTINATION,
  SUPPORT_DESTINATION_META,
  supportService,
} from '../../services/support';
import type {
  SupportCategory,
  SupportDestination,
  SupportTicket,
  SupportTicketPriority,
} from '../../types/support';

interface ContactSupportModalProps {
  open: boolean;
  onClose: () => void;
  initialDestination?: SupportDestination;
  initialCategory?: SupportCategory;
  initialSubject?: string;
  onCreated?: (ticket: SupportTicket) => void;
}

export default function ContactSupportModal({
  open,
  onClose,
  initialDestination = 'EXAMGUARD_PLATFORM_SUPPORT',
  initialCategory,
  initialSubject = '',
  onCreated,
}: ContactSupportModalProps) {
  const { user } = useAuth();
  const [destination, setDestination] = useState<SupportDestination>(initialDestination);
  const [category, setCategory] = useState<SupportCategory>(
    initialCategory ?? SUPPORT_CATEGORIES_BY_DESTINATION[initialDestination][0].value,
  );
  const [priority, setPriority] = useState<SupportTicketPriority>('NORMAL');
  const [examReference, setExamReference] = useState('');
  const [subject, setSubject] = useState(initialSubject);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTicket, setCreatedTicket] = useState<SupportTicket | null>(null);

  useEffect(() => {
    if (!open) return;
    setDestination(initialDestination);
    const validCategories = SUPPORT_CATEGORIES_BY_DESTINATION[initialDestination];
    const matched = validCategories.find((c) => c.value === initialCategory);
    setCategory(matched ? matched.value : validCategories[0].value);
    setSubject(initialSubject);
    setDescription('');
    setExamReference('');
    setPriority('NORMAL');
    setError(null);
    setCreatedTicket(null);
  }, [open, initialDestination, initialCategory, initialSubject]);

  if (!open) return null;

  function handleDestinationSwitch(next: SupportDestination) {
    setDestination(next);
    const list = SUPPORT_CATEGORIES_BY_DESTINATION[next];
    if (!list.some((item) => item.value === category)) {
      setCategory(list[0].value);
    }
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (subject.trim().length < 5) {
      setError('Please enter a subject of at least 5 characters.');
      return;
    }
    if (description.trim().length < 15) {
      setError('Please provide at least 15 characters describing your issue or concern.');
      return;
    }

    setSubmitting(true);
    try {
      const ticket = await supportService.createTicket({
        destination,
        category,
        subject: subject.trim(),
        description: description.trim(),
        priority,
        examReference: examReference.trim() || undefined,
      });
      setCreatedTicket(ticket);
      onCreated?.(ticket);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit your support request right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const availableCategories = SUPPORT_CATEGORIES_BY_DESTINATION[destination];

  return (
    <div
      className="help-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-support-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="help-modal-panel">
        <div className="help-modal-header">
          <div>
            <span className="help-eyebrow">AUTHENTICATED SUPPORT DESK</span>
            <h2 id="contact-support-modal-title">Contact Support</h2>
          </div>
          <button
            type="button"
            className="help-icon-btn"
            aria-label="Close modal"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {createdTicket ? (
          <div className="help-modal-success">
            <div className="help-success-badge">
              <CheckCircle2 size={28} />
            </div>
            <h3>Support Request Submitted</h3>
            <p>
              Your request has been routed to{' '}
              <strong>{SUPPORT_DESTINATION_META[createdTicket.destination].label}</strong>.
            </p>
            <div className="help-ref-box">
              <span>Ticket Reference Number</span>
              <strong>{createdTicket.referenceNumber}</strong>
            </div>
            <div className="help-modal-success-actions">
              <Link
                to={`/help/tickets/${createdTicket.id}`}
                className="help-btn help-btn-primary"
                onClick={onClose}
              >
                Open Ticket Conversation
                <ArrowRight size={16} />
              </Link>
              <Link
                to="/help/tickets"
                className="help-btn help-btn-secondary"
                onClick={onClose}
              >
                View My Support History
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="help-modal-form">
            <div className="help-destination-selector" role="radiogroup" aria-label="Support destination">
              {(
                ['EXAMGUARD_PLATFORM_SUPPORT', 'ACADEMIC_QUALITY_MUST'] as SupportDestination[]
              ).map((destKey) => {
                const meta = SUPPORT_DESTINATION_META[destKey];
                const active = destination === destKey;
                const Icon = destKey === 'EXAMGUARD_PLATFORM_SUPPORT' ? Wrench : GraduationCap;
                return (
                  <button
                    key={destKey}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`help-dest-card ${active ? 'is-selected' : ''}`}
                    onClick={() => handleDestinationSwitch(destKey)}
                  >
                    <div className="help-dest-card-head">
                      <span className="help-dest-icon">
                        <Icon size={18} />
                      </span>
                      <div>
                        <strong>{meta.label}</strong>
                        <small>{meta.tagline}</small>
                      </div>
                    </div>
                    <p>{meta.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="help-requester-strip">
              <div>
                <span>Submitting as</span>
                <strong>{user?.fullName ?? 'Authenticated User'}</strong>
              </div>
              <div>
                <span>Account Email</span>
                <strong>{user?.email ?? '—'}</strong>
              </div>
              <div>
                <span>Role</span>
                <strong className="help-role-pill">{user?.role ?? 'USER'}</strong>
              </div>
            </div>

            {error && (
              <div className="help-alert help-alert-error" role="alert">
                <AlertCircle size={17} />
                <span>{error}</span>
              </div>
            )}

            <div className="help-form-grid">
              <label className="help-field">
                <span>Request Category *</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportCategory)}
                  required
                >
                  {availableCategories.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="help-field">
                <span>Urgency / Priority</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                >
                  <option value="LOW">Low — General inquiry</option>
                  <option value="NORMAL">Normal — Standard review</option>
                  <option value="HIGH">High — Time-sensitive</option>
                  <option value="URGENT">Urgent — Active exam blocking</option>
                </select>
              </label>
            </div>

            <div className="help-form-grid">
              <label className="help-field">
                <span>Subject *</span>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={
                    destination === 'EXAMGUARD_PLATFORM_SUPPORT'
                      ? 'e.g., Webcam blocked during CSC 3102 mid-semester exam'
                      : 'e.g., Request for marking review on BIT 2204 Paper'
                  }
                  maxLength={160}
                  required
                />
              </label>

              <label className="help-field">
                <span>Examination / Unit Reference (optional)</span>
                <input
                  type="text"
                  value={examReference}
                  onChange={(e) => setExamReference(e.target.value)}
                  placeholder="e.g., CSC 3102 · Main Exam"
                  maxLength={120}
                />
              </label>
            </div>

            <label className="help-field">
              <span>Detailed Description *</span>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Include what happened, when it occurred, any error text displayed, and steps you already tried..."
                maxLength={5000}
                required
              />
            </label>

            <div className="help-modal-actions">
              <button type="button" className="help-btn help-btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="help-btn help-btn-primary"
                disabled={submitting}
              >
                <Send size={15} />
                <span>{submitting ? 'Submitting Request…' : 'Submit Support Request'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
