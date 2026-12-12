import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  MessageSquarePlus,
  RefreshCw,
  Ticket,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import ContactSupportModal from '../../components/help/ContactSupportModal';
import AppShell from '../../components/shared/AppShell';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_DESTINATION_META,
  SUPPORT_STATUS_LABELS,
  supportService,
} from '../../services/support';
import type { SupportTicket, SupportTicketStatus } from '../../types/support';

export default function SupportTicketsPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<SupportTicketStatus | 'ALL'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await supportService.listMyTickets();
      setTickets(rows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load your support requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const filtered =
    statusFilter === 'ALL'
      ? tickets
      : tickets.filter((ticket) => ticket.status === statusFilter);

  return (
    <AppShell
      title="My Support Requests"
      subtitle="Track your submitted ExamGuard Platform Support and Academic Quality at MUST tickets."
    >
      <div className="help-page">
        <div className="help-breadcrumb-bar">
          <Link to="/help" className="help-back-link">
            <ArrowLeft size={16} />
            <span>Back to Help &amp; Support Center</span>
          </Link>

          <div className="help-hero-actions">
            <button
              type="button"
              className="help-btn help-btn-secondary"
              onClick={() => void loadTickets()}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'help-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="help-btn help-btn-primary"
              onClick={() => setModalOpen(true)}
            >
              <MessageSquarePlus size={16} />
              <span>New Support Request</span>
            </button>
          </div>
        </div>

        <div className="help-status-tabs">
          {(['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const).map((st) => {
            const count =
              st === 'ALL'
                ? tickets.length
                : tickets.filter((t) => t.status === st).length;
            return (
              <button
                key={st}
                type="button"
                className={`help-pill-btn ${statusFilter === st ? 'is-active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st === 'ALL' ? 'All Requests' : SUPPORT_STATUS_LABELS[st]} ({count})
              </button>
            );
          })}
        </div>

        {error && (
          <div className="help-alert help-alert-error" role="alert">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="help-empty-card">Loading your support request history…</div>
        ) : filtered.length === 0 ? (
          <div className="help-empty-card">
            <Ticket size={28} />
            <h3>No support requests found</h3>
            <p>
              {tickets.length === 0
                ? 'You have not submitted any support or academic quality requests yet.'
                : 'No tickets match the selected status filter.'}
            </p>
            <button
              type="button"
              className="help-btn help-btn-primary"
              onClick={() => setModalOpen(true)}
            >
              <MessageSquarePlus size={16} />
              <span>Submit a Support Request</span>
            </button>
          </div>
        ) : (
          <div className="help-ticket-list">
            {filtered.map((ticket) => (
              <Link
                key={ticket.id}
                to={`/help/tickets/${ticket.id}`}
                className="help-ticket-row-card"
              >
                <div className="help-ticket-row-main">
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
                  <h4>{ticket.subject}</h4>
                  <p>{ticket.description}</p>
                </div>

                <div className="help-ticket-row-side">
                  <span className={`help-status-badge status-${ticket.status.toLowerCase()}`}>
                    {SUPPORT_STATUS_LABELS[ticket.status]}
                  </span>
                  <small>Updated {new Date(ticket.updatedAt).toLocaleString()}</small>
                  <span className="help-read-link">
                    Open thread ({ticket._count?.messages ?? 1}) <ArrowRight size={14} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <ContactSupportModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={() => void loadTickets()}
      />
    </AppShell>
  );
}
