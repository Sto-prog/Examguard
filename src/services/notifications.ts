import { api } from './api';

export interface NotificationMetadata {
  referenceNumber?: string;
  destination?: 'EXAMGUARD_PLATFORM_SUPPORT' | 'ACADEMIC_QUALITY_MUST' | string;
  category?: string;
  senderRole?: string;
  status?: string;
  audience?: 'REQUESTER' | 'STAFF' | string;
  examId?: string;
  programmeUnitId?: string;
  unitCode?: string;
  [key: string]: unknown;
}

export interface UserNotification {
  id: string;
  type?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  messageId?: string | null;
  metadata?: NotificationMetadata | null;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export function resolveNotificationDestination(
  notification: UserNotification,
  role?: string | null,
): string | null {
  const type = notification.type ?? '';
  const entityType = notification.entityType ?? '';
  const entityId = notification.entityId?.trim() || '';
  const messageId = notification.messageId?.trim() || '';
  const audience = typeof notification.metadata?.audience === 'string'
    ? notification.metadata.audience
    : '';

  if (entityType === 'SupportTicket' && entityId) {
    const encodedTicketId = encodeURIComponent(entityId);
    const messageParam = messageId ? `messageId=${encodeURIComponent(messageId)}` : '';

    if (type === 'SUPPORT_TICKET_CREATED' || (type === 'SUPPORT_REPLY' && audience === 'STAFF')) {
      if (role === 'ADMIN') {
        return `/admin/support?ticketId=${encodedTicketId}${messageParam ? `&${messageParam}` : ''}`;
      }
      if (role === 'COD') {
        return `/cod/academic-quality?ticketId=${encodedTicketId}${messageParam ? `&${messageParam}` : ''}`;
      }
      return `/help/tickets/${encodedTicketId}${messageParam ? `?${messageParam}` : ''}`;
    }

    if (type === 'SUPPORT_REPLY' || type === 'SUPPORT_STATUS_UPDATED') {
      return `/help/tickets/${encodedTicketId}${messageParam ? `?${messageParam}` : ''}`;
    }
  }

  if (
    type === 'TEACHING_ALLOCATION_ASSIGNED' ||
    type === 'TEACHING_ALLOCATION_UPDATED' ||
    type === 'COD_ADVISORY'
  ) {
    if (role === 'LECTURER') {
      if (type === 'COD_ADVISORY' && !entityId) {
        return '/lecturer/dashboard';
      }
      return '/lecturer/units';
    }
    return null;
  }

  if (
    type === 'EXAM_TERMINATED' ||
    type === 'EXAM_RESULT' ||
    type === 'EXAM_PUBLISHED' ||
    type === 'EXAM_PASSCODE_SHARED' ||
    type === 'EXAM_SCHEDULE_UPDATED' ||
    type === 'EXAM_INVIGILATION_ASSIGNED' ||
    type === 'EXAM_REPORT_READY' ||
    type === 'EXAM_MARKING_PENDING'
  ) {
    if (role === 'STUDENT') {
      if (type === 'EXAM_TERMINATED' || type === 'EXAM_RESULT') {
        return '/student/results';
      }
      if (type === 'EXAM_PUBLISHED' || type === 'EXAM_PASSCODE_SHARED' || type === 'EXAM_SCHEDULE_UPDATED') {
        return '/student/exams';
      }
    }
    if (role === 'LECTURER') {
      if (type === 'EXAM_REPORT_READY' && entityId) {
        return `/lecturer/exams/${encodeURIComponent(entityId)}/report`;
      }
      if (type === 'EXAM_MARKING_PENDING') {
        return entityId ? `/lecturer/exams/${encodeURIComponent(entityId)}/mark` : '/lecturer/marking';
      }
      if (type === 'EXAM_INVIGILATION_ASSIGNED' || type === 'EXAM_SCHEDULE_UPDATED') {
        return '/lecturer/invigilations';
      }
    }
    return null;
  }

  if (
    type === 'ACCOUNT_EMAIL_UPDATED' ||
    type === 'ACCOUNT_APPROVED' ||
    type === 'ACCOUNT_REJECTED' ||
    type === 'ACCOUNT_UPDATED'
  ) {
    if (role === 'STUDENT' || role === 'LECTURER' || role === 'COD' || role === 'ADMIN') {
      return '/account/profile';
    }
    return null;
  }

  return null;
}

export const notificationService = {
  list: () => api<UserNotification[]>('/notifications'),
  markRead: (id: string) =>
    api<{ success: boolean }>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () =>
    api<{ success: boolean; count: number }>('/notifications/read-all', { method: 'PATCH' }),
};
