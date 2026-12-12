import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  Send,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import { useAuth } from '../../hooks/useAuth';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_DESTINATION_META,
  SUPPORT_STATUS_LABELS,
  supportService,
} from '../../services/support';
import type { SupportTicket } from '../../types/support';

export default function SupportTicketDetailPage() {
  const { ticketId } = useParams<{ ticketId: string }>();
  const [searchParams] = useSearchParams();
  const highlightedMessageId = searchParams.get('messageId');
  const { user } = useAuth();

  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [sending, setSending] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);
  const scrolledMessageRef = useRef<string | null>(null);

  const loadTicket = useCallback(async () => {
    if (!ticketId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await supportService.getTicket(ticketId);
      setTicket(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'This support ticket could not be found or you do not have permission to view it.',
      );
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    void loadTicket();
  }, [loadTicket]);

  useEffect(() => {
    if (!ticket || !highlightedMessageId) return;
    const scrollKey = `${ticket.id}:${highlightedMessageId}`;
    if (scrolledMessageRef.current === scrollKey) return;
    const hasMessage = (ticket.messages ?? []).some((m) => m.id === highlightedMessageId);
    if (!hasMessage) return;

    const timer = window.setTimeout(() => {
      const targetEl = document.querySelector<HTMLElement>(
        `[data-message-id="${CSS.escape(highlightedMessageId)}"]`,
      );
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        scrolledMessageRef.current = scrollKey;
      }
    }, 80);

    return () => window.clearTimeout(timer);
  }, [ticket, highlightedMessageId]);

  async function handleSendReply(e: FormEvent) {
    e.preventDefault();
    if (!ticket || !replyBody.trim()) return;
    setSending(true);
    setError(null);
    setSentNotice(false);
    try {
      await supportService.addMessage(ticket.id, replyBody.trim());
      setReplyBody('');
      setSentNotice(true);
      await loadTicket();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send your reply.');
    } finally {
      setSending(false);
    }
  }

  const backTarget =
    ticket && user && ticket.requesterId !== user.id && user.role === 'ADMIN'
      ? { to: '/admin/support', label: 'Back to Support Inbox' }
      : ticket && user && ticket.requesterId !== user.id && user.role === 'COD'
        ? { to: '/cod/academic-quality', label: 'Back to Academic Quality Inbox' }
        : { to: '/help/tickets', label: 'Back to My Support Requests' };

  return (
    <AppShell
      title={ticket ? `Ticket ${ticket.referenceNumber}` : 'Support Ticket'}
      subtitle={
        ticket
          ? SUPPORT_DESTINATION_META[ticket.destination].label
          : 'Support Request Conversation'
      }
    >
      <div className="help-page">
        <div className="help-breadcrumb-bar">
          <Link to={backTarget.to} className="help-back-link">
            <ArrowLeft size={16} />
            <span>{backTarget.label}</span>
          </Link>
        </div>

        {loading ? (
          <div className="help-empty-card">Loading support ticket…</div>
        ) : error && !ticket ? (
          <div className="help-empty-card">
            <AlertCircle size={28} />
            <h3>Ticket Unavailable</h3>
            <p>{error}</p>
            <Link to={backTarget.to} className="help-btn help-btn-primary">
              {backTarget.label}
            </Link>
          </div>
        ) : ticket ? (
          <div className="help-ticket-detail-card">
            <div className="help-ticket-detail-header">
              <div>
                <div className="help-ticket-badges">
                  <span className="help-ticket-ref">{ticket.referenceNumber}</span>
                  <span
                    className={`help-dest-badge dest-${ticket.destination.toLowerCase()}`}
                  >
                    {SUPPORT_DESTINATION_META[ticket.destination].label}
                  </span>
                  <span className="help-category-pill">
                    {SUPPORT_CATEGORY_LABELS[ticket.category]}
                  </span>
                </div>
                <h2>{ticket.subject}</h2>
              </div>

              <span className={`help-status-badge status-${ticket.status.toLowerCase()}`}>
                {SUPPORT_STATUS_LABELS[ticket.status]}
              </span>
            </div>

            <div className="help-requester-details-grid">
              <div>
                <span>Submitted By</span>
                <strong>
                  {ticket.requester?.fullName} ({ticket.requesterRole})
                </strong>
              </div>
              <div>
                <span>Examination / Unit Reference</span>
                <strong>{ticket.examReference || 'None provided'}</strong>
              </div>
              <div>
                <span>Created &amp; Last Updated</span>
                <strong>
                  <Clock size={13} /> {new Date(ticket.createdAt).toLocaleString()}
                </strong>
                <small>Updated {new Date(ticket.updatedAt).toLocaleString()}</small>
              </div>
            </div>

            {error && (
              <div className="help-alert help-alert-error" role="alert">
                <AlertCircle size={17} />
                <span>{error}</span>
              </div>
            )}

            {sentNotice && (
              <div className="help-alert help-alert-success" role="status">
                <CheckCircle2 size={17} />
                <span>Your message has been added to this ticket.</span>
              </div>
            )}

            <div className="help-thread-list">
              {(ticket.messages ?? []).map((msg) => {
                const isHighlighted = highlightedMessageId === msg.id;
                return (
                  <article
                    key={msg.id}
                    data-message-id={msg.id}
                    className={`help-thread-msg ${msg.isStaffNote ? 'is-staff' : 'is-requester'} ${
                      isHighlighted ? 'is-highlighted' : ''
                    }`}
                  >
                    <div className="help-thread-msg-head">
                      <div>
                        <strong>{msg.sender?.fullName ?? 'User'}</strong>
                        <span className="help-role-pill">
                          {msg.isStaffNote ? `${msg.senderRole} · Support Team` : msg.senderRole}
                        </span>
                        {isHighlighted && (
                          <span className="help-msg-highlight-tag">Referenced reply</span>
                        )}
                      </div>
                      <time>{new Date(msg.createdAt).toLocaleString()}</time>
                    </div>
                    <p>{msg.body}</p>
                  </article>
                );
              })}
            </div>

            {ticket.status === 'CLOSED' && !ticket.canManage ? (
              <div className="help-closed-banner">
                <Lock size={16} />
                <span>
                  This ticket is closed. If you still need help, please open a new request from
                  the Help Center.
                </span>
              </div>
            ) : (
              <form onSubmit={handleSendReply} className="help-reply-form">
                <label className="help-field">
                  <span>Add a Follow-Up Message</span>
                  <textarea
                    rows={3}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Provide additional context or respond to the support team..."
                    required
                  />
                </label>
                <div className="help-reply-actions">
                  <button
                    type="submit"
                    className="help-btn help-btn-primary"
                    disabled={sending || !replyBody.trim()}
                  >
                    <Send size={15} />
                    <span>{sending ? 'Sending…' : 'Send Message'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
