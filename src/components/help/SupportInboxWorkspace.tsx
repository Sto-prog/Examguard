import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Filter,
  Inbox,
  RefreshCw,
  Search,
  Send,
  UserCheck,
} from 'lucide-react';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_DESTINATION_META,
  SUPPORT_STATUS_LABELS,
  supportService,
} from '../../services/support';
import type {
  SupportCategory,
  SupportDestination,
  SupportTicket,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../types/support';

interface SupportInboxWorkspaceProps {
  mode: 'ADMIN' | 'COD';
}

export default function SupportInboxWorkspace({ mode }: SupportInboxWorkspaceProps) {
  const [searchParams] = useSearchParams();
  const deepLinkedTicketId = searchParams.get('ticketId');
  const highlightedMessageId = searchParams.get('messageId');
  const scrolledMessageRef = useRef<string | null>(null);

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(deepLinkedTicketId);
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [destinationFilter, setDestinationFilter] = useState<SupportDestination | ''>(
    mode === 'COD' ? 'ACADEMIC_QUALITY_MUST' : '',
  );
  const [categoryFilter, setCategoryFilter] = useState<SupportCategory | ''>('');
  const [statusFilter, setStatusFilter] = useState<SupportTicketStatus | ''>('');
  const [searchQuery, setSearchQuery] = useState('');

  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadInbox = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const data = await supportService.listInboxTickets({
        destination: mode === 'COD' ? 'ACADEMIC_QUALITY_MUST' : destinationFilter,
        category: categoryFilter,
        status: statusFilter,
        search: searchQuery,
      });
      setTickets(data);
      if (data.length > 0 && (!selectedId || !data.some((t) => t.id === selectedId))) {
        setSelectedId(data[0].id);
      } else if (data.length === 0) {
        setSelectedId(null);
        setActiveTicket(null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load support queue.');
    } finally {
      setLoadingList(false);
    }
  }, [mode, destinationFilter, categoryFilter, statusFilter, searchQuery, selectedId]);

  useEffect(() => {
    if (deepLinkedTicketId) {
      setSelectedId(deepLinkedTicketId);
    }
  }, [deepLinkedTicketId]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setLoadingDetail(true);
    supportService
      .getTicket(selectedId)
      .then((detail) => {
        if (active) setActiveTicket(detail);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load ticket details.');
        }
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  useEffect(() => {
    if (!activeTicket || !highlightedMessageId) return;
    const scrollKey = `${activeTicket.id}:${highlightedMessageId}`;
    if (scrolledMessageRef.current === scrollKey) return;
    const hasMessage = (activeTicket.messages ?? []).some((m) => m.id === highlightedMessageId);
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
  }, [activeTicket, highlightedMessageId]);

  async function handleReply(e: FormEvent) {
    e.preventDefault();
    if (!activeTicket || !replyBody.trim()) return;
    setSendingReply(true);
    setNotice(null);
    setError(null);
    try {
      await supportService.addMessage(activeTicket.id, replyBody.trim());
      setReplyBody('');
      const refreshed = await supportService.getTicket(activeTicket.id);
      setActiveTicket(refreshed);
      await loadInbox();
      setNotice('Reply sent and requester notified.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send reply.');
    } finally {
      setSendingReply(false);
    }
  }

  async function handleStatusChange(
    nextStatus: SupportTicketStatus,
    nextPriority?: SupportTicketPriority,
  ) {
    if (!activeTicket) return;
    setUpdatingStatus(true);
    setNotice(null);
    setError(null);
    try {
      await supportService.updateStatus(activeTicket.id, {
        status: nextStatus,
        priority: nextPriority,
      });
      const refreshed = await supportService.getTicket(activeTicket.id);
      setActiveTicket(refreshed);
      await loadInbox();
      setNotice(`Ticket updated to ${SUPPORT_STATUS_LABELS[nextStatus]}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update ticket status.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  const openCount = tickets.filter((t) => t.status === 'OPEN').length;
  const inProgressCount = tickets.filter((t) => t.status === 'IN_PROGRESS').length;

  return (
    <div className="help-page">
      <div className="help-inbox-summary-bar">
        <div className="help-stat-chip">
          <span>Visible Queue</span>
          <strong>{tickets.length}</strong>
        </div>
        <div className="help-stat-chip">
          <span>Open</span>
          <strong>{openCount}</strong>
        </div>
        <div className="help-stat-chip">
          <span>In Progress</span>
          <strong>{inProgressCount}</strong>
        </div>
        <button
          type="button"
          className="help-btn help-btn-secondary"
          onClick={() => void loadInbox()}
          disabled={loadingList}
        >
          <RefreshCw size={15} className={loadingList ? 'help-spin' : ''} />
          <span>Refresh Queue</span>
        </button>
      </div>

      <div className="help-inbox-filters">
        <div className="help-search-input-wrap">
          <Search size={16} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search reference, subject, exam code, or requester..."
            aria-label="Search tickets"
          />
        </div>

        {mode === 'ADMIN' && (
          <select
            value={destinationFilter}
            onChange={(e) => setDestinationFilter(e.target.value as SupportDestination | '')}
            aria-label="Filter by destination"
          >
            <option value="">All Destinations</option>
            <option value="EXAMGUARD_PLATFORM_SUPPORT">ExamGuard Platform Support</option>
            <option value="ACADEMIC_QUALITY_MUST">Academic Quality at MUST</option>
          </select>
        )}

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as SupportCategory | '')}
          aria-label="Filter by category"
        >
          <option value="">All Categories</option>
          {Object.entries(SUPPORT_CATEGORY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as SupportTicketStatus | '')}
          aria-label="Filter by status"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">Open</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      {error && (
        <div className="help-alert help-alert-error" role="alert">
          <AlertCircle size={17} />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="help-alert help-alert-success" role="status">
          <CheckCircle2 size={17} />
          <span>{notice}</span>
        </div>
      )}

      <div className="help-inbox-layout">
        <div className="help-inbox-list" aria-label="Ticket queue">
          {loadingList ? (
            <div className="help-empty-card">Loading authorized support tickets…</div>
          ) : tickets.length === 0 ? (
            <div className="help-empty-card">
              <Inbox size={26} />
              <h4>No matching tickets</h4>
              <p>
                {mode === 'COD'
                  ? 'No Academic Quality at MUST tickets currently match your departmental scope and filters.'
                  : 'No support requests match the current filter criteria.'}
              </p>
            </div>
          ) : (
            tickets.map((ticket) => {
              const selected = ticket.id === selectedId;
              return (
                <button
                  key={ticket.id}
                  type="button"
                  className={`help-inbox-item ${selected ? 'is-selected' : ''}`}
                  onClick={() => {
                    setSelectedId(ticket.id);
                    setNotice(null);
                  }}
                >
                  <div className="help-inbox-item-top">
                    <span className="help-ticket-ref">{ticket.referenceNumber}</span>
                    <span className={`help-status-badge status-${ticket.status.toLowerCase()}`}>
                      {SUPPORT_STATUS_LABELS[ticket.status]}
                    </span>
                  </div>
                  <strong>{ticket.subject}</strong>
                  <div className="help-inbox-item-meta">
                    <span
                      className={`help-dest-badge dest-${ticket.destination.toLowerCase()}`}
                    >
                      {SUPPORT_DESTINATION_META[ticket.destination].shortLabel}
                    </span>
                    <span>{SUPPORT_CATEGORY_LABELS[ticket.category]}</span>
                  </div>
                  <div className="help-inbox-item-foot">
                    <span>
                      {ticket.requester?.fullName ?? 'Requester'} ({ticket.requesterRole})
                    </span>
                    <small>{new Date(ticket.updatedAt).toLocaleDateString()}</small>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="help-inbox-detail">
          {!selectedId ? (
            <div className="help-empty-card">
              <Filter size={26} />
              <h4>Select a ticket to inspect</h4>
              <p>Choose a support request from the queue to view full history and respond.</p>
            </div>
          ) : loadingDetail || !activeTicket ? (
            <div className="help-empty-card">Loading ticket conversation…</div>
          ) : (
            <div className="help-ticket-detail-card">
              <div className="help-ticket-detail-header">
                <div>
                  <div className="help-ticket-badges">
                    <span className="help-ticket-ref">{activeTicket.referenceNumber}</span>
                    <span
                      className={`help-dest-badge dest-${activeTicket.destination.toLowerCase()}`}
                    >
                      {SUPPORT_DESTINATION_META[activeTicket.destination].label}
                    </span>
                    <span className="help-category-pill">
                      {SUPPORT_CATEGORY_LABELS[activeTicket.category]}
                    </span>
                  </div>
                  <h3>{activeTicket.subject}</h3>
                </div>

                <div className="help-status-controls">
                  <label>
                    <span>Status</span>
                    <select
                      value={activeTicket.status}
                      disabled={updatingStatus}
                      onChange={(e) =>
                        void handleStatusChange(e.target.value as SupportTicketStatus)
                      }
                    >
                      <option value="OPEN">Open</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="RESOLVED">Resolved</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </label>

                  <label>
                    <span>Priority</span>
                    <select
                      value={activeTicket.priority}
                      disabled={updatingStatus}
                      onChange={(e) =>
                        void handleStatusChange(
                          activeTicket.status,
                          e.target.value as SupportTicketPriority,
                        )
                      }
                    >
                      <option value="LOW">Low</option>
                      <option value="NORMAL">Normal</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="help-requester-details-grid">
                <div>
                  <span>Requester</span>
                  <strong>
                    {activeTicket.requester?.fullName} ({activeTicket.requesterRole})
                  </strong>
                  <small>{activeTicket.requester?.email}</small>
                </div>
                <div>
                  <span>School / Scope</span>
                  <strong>{activeTicket.schoolName ?? 'Institutional Scope'}</strong>
                  <small>
                    <Clock size={12} /> Opened {new Date(activeTicket.createdAt).toLocaleString()}
                  </small>
                </div>
                <div>
                  <span>Exam / Unit Reference</span>
                  <strong>{activeTicket.examReference || 'Not specified'}</strong>
                  {activeTicket.assignedTo && (
                    <small>
                      <UserCheck size={12} /> Handler: {activeTicket.assignedTo.fullName}
                    </small>
                  )}
                </div>
              </div>

              <div className="help-thread-list">
                {(activeTicket.messages ?? []).map((msg) => {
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
                          <strong>{msg.sender?.fullName ?? 'Participant'}</strong>
                          <span className="help-role-pill">
                            {msg.isStaffNote ? `${msg.senderRole} · Staff` : msg.senderRole}
                          </span>
                          {isHighlighted && (
                            <span className="help-msg-highlight-tag">Referenced message</span>
                          )}
                        </div>
                        <time>{new Date(msg.createdAt).toLocaleString()}</time>
                      </div>
                      <p>{msg.body}</p>
                    </article>
                  );
                })}
              </div>

              <form onSubmit={handleReply} className="help-reply-form">
                <label className="help-field">
                  <span>Official Response</span>
                  <textarea
                    rows={3}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write a clear response to the requester. Submitting will notify them in ExamGuard..."
                    required
                  />
                </label>
                <div className="help-reply-actions">
                  <button
                    type="submit"
                    className="help-btn help-btn-primary"
                    disabled={sendingReply || !replyBody.trim()}
                  >
                    <Send size={15} />
                    <span>{sendingReply ? 'Sending Reply…' : 'Send Staff Reply'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
