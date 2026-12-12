import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Bell, Check, CheckCheck, Clock3 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import {
  notificationService,
  resolveNotificationDestination,
  type UserNotification,
} from '../../services/notifications';

export default function NotificationCenter() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [items, setItems] = useState<UserNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pendingReadIdsRef = useRef<Set<string>>(new Set());
  const locallyReadIdsRef = useRef<Set<string>>(new Set());
  const unreadCount = items.filter((item) => !item.readAt).length;

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await notificationService.list();
        if (!active) return;
        setItems(
          result.map((entry) => {
            if (entry.readAt) {
              locallyReadIdsRef.current.delete(entry.id);
              return entry;
            }
            if (locallyReadIdsRef.current.has(entry.id)) {
              return { ...entry, readAt: new Date().toISOString() };
            }
            return entry;
          }),
        );
      } catch {
        // Notifications are an enhancement; a temporary fetch error must not block the workspace.
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = window.setInterval(() => {
      void load();
    }, 20000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent | globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  async function markRead(item: UserNotification) {
    if (item.readAt || pendingReadIdsRef.current.has(item.id)) return;
    pendingReadIdsRef.current.add(item.id);
    locallyReadIdsRef.current.add(item.id);
    const readTimestamp = new Date().toISOString();
    setItems((current) =>
      current.map((entry) => (entry.id === item.id ? { ...entry, readAt: readTimestamp } : entry)),
    );
    try {
      await notificationService.markRead(item.id);
    } catch {
      locallyReadIdsRef.current.delete(item.id);
      try {
        const refreshed = await notificationService.list();
        setItems(refreshed);
      } catch {
        // Keep the local state visible if offline.
      }
    } finally {
      pendingReadIdsRef.current.delete(item.id);
    }
  }

  async function markAllRead() {
    if (!unreadCount) return;
    const readTimestamp = new Date().toISOString();
    const unreadIds = items.filter((item) => !item.readAt).map((item) => item.id);
    unreadIds.forEach((id) => locallyReadIdsRef.current.add(id));
    setItems((current) =>
      current.map((entry) => (entry.readAt ? entry : { ...entry, readAt: readTimestamp })),
    );
    try {
      await notificationService.markAllRead();
    } catch {
      unreadIds.forEach((id) => locallyReadIdsRef.current.delete(id));
      try {
        setItems(await notificationService.list());
      } catch {
        // Keep local state visible.
      }
    }
  }

  function handleActivateNotification(item: UserNotification, destination: string | null) {
    void markRead(item);
    if (destination) {
      setOpen(false);
      navigate(destination);
    }
  }

  function handleRowKeyDown(
    event: KeyboardEvent<HTMLDivElement>,
    item: UserNotification,
    destination: string | null,
  ) {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleActivateNotification(item, destination);
    }
  }

  return (
    <div className="notification-center" ref={containerRef}>
      <button
        className={`notification-trigger ${open ? 'is-open' : ''}`}
        type="button"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={19} />
        {unreadCount > 0 && (
          <span className="notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>
        )}
      </button>
      {open && (
        <div className="notification-popover" role="dialog" aria-label="Notifications">
          <div className="notification-popover-heading">
            <div>
              <b>Notifications</b>
              <small>
                {unreadCount
                  ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}`
                  : 'You’re all caught up'}
              </small>
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                className="notification-heading-icon is-actionable"
                aria-label="Mark all notifications as read"
                title="Mark all as read"
                onClick={() => void markAllRead()}
              >
                <CheckCheck size={17} />
              </button>
            ) : (
              <span className="notification-heading-icon" aria-hidden="true">
                <CheckCheck size={17} />
              </span>
            )}
          </div>
          <div className="notification-popover-list">
            {loading && !items.length ? (
              <div className="notification-empty">Loading your updates…</div>
            ) : items.length ? (
              items.slice(0, 12).map((item) => {
                const destination = resolveNotificationDestination(item, user?.role);
                const isUnread = !item.readAt;
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    className={`notification-item ${isUnread ? 'is-unread' : ''} ${
                      destination ? 'is-actionable' : ''
                    }`}
                    aria-label={`${item.title}${isUnread ? ', unread' : ''}${
                      destination ? '. Opens related page' : ''
                    }`}
                    onClick={() => handleActivateNotification(item, destination)}
                    onKeyDown={(e) => handleRowKeyDown(e, item, destination)}
                  >
                    <span className="notification-item-dot" aria-hidden="true" />
                    <span className="notification-item-copy">
                      <b>{item.title}</b>
                      <span>{item.message}</span>
                      <small>
                        <Clock3 size={12} /> {new Date(item.createdAt).toLocaleString()}
                        {destination && (
                          <span className="notification-item-link-hint" aria-hidden="true">
                            · View <ArrowUpRight size={11} />
                          </span>
                        )}
                      </small>
                    </span>
                    {isUnread && (
                      <button
                        type="button"
                        className="notification-item-mark-read"
                        aria-label={`Mark "${item.title}" as read`}
                        title="Mark as read"
                        onClick={(e) => {
                          e.stopPropagation();
                          void markRead(item);
                        }}
                      >
                        <Check size={13} />
                      </button>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="notification-empty">
                No notifications yet. Important ExamGuard updates will appear here.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
