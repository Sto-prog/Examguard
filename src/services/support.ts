import { api } from './api';
import type {
  SupportCategory,
  SupportDestination,
  SupportTicket,
  SupportTicketMessage,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../types/support';

export interface CreateSupportTicketPayload {
  destination: SupportDestination;
  category: SupportCategory;
  subject: string;
  description: string;
  priority?: SupportTicketPriority;
  examReference?: string;
}

export interface InboxFilters {
  destination?: SupportDestination | '';
  category?: SupportCategory | '';
  status?: SupportTicketStatus | '';
  search?: string;
}

export const SUPPORT_DESTINATION_META: Record<
  SupportDestination,
  {
    label: string;
    shortLabel: string;
    tagline: string;
    description: string;
  }
> = {
  EXAMGUARD_PLATFORM_SUPPORT: {
    label: 'ExamGuard Platform Support',
    shortLabel: 'Platform Support',
    tagline: 'Technical & System Assistance',
    description:
      'For login issues, camera/microphone setup, examination interruptions, submission errors, platform bugs, and technical troubleshooting.',
  },
  ACADEMIC_QUALITY_MUST: {
    label: 'Academic Quality at MUST',
    shortLabel: 'Academic Quality',
    tagline: 'Academic Governance & Quality Assurance',
    description:
      'For examination fairness concerns, lecturer conduct reports, marking disputes, academic procedure complaints, and institutional feedback.',
  },
};

export const SUPPORT_CATEGORIES_BY_DESTINATION: Record<
  SupportDestination,
  Array<{ value: SupportCategory; label: string }>
> = {
  EXAMGUARD_PLATFORM_SUPPORT: [
    { value: 'LOGIN_ACCOUNT_ACCESS', label: 'Login & Account Access' },
    { value: 'CAMERA_MICROPHONE', label: 'Camera & Microphone Problems' },
    { value: 'EXAM_INTERRUPTION', label: 'Examination Interruption / Frozen Page' },
    { value: 'SUBMISSION_FAILURE', label: 'Answer Saving or Submission Failure' },
    { value: 'PLATFORM_BUG', label: 'Platform Bug or Display Issue' },
    { value: 'TECHNICAL_ASSISTANCE', label: 'General Technical Assistance' },
  ],
  ACADEMIC_QUALITY_MUST: [
    { value: 'MARKING_DISPUTE', label: 'Marking Dispute / Remark Review' },
    { value: 'EXAM_FAIRNESS', label: 'Examination Fairness Concern' },
    { value: 'LECTURER_CONDUCT', label: 'Lecturer Conduct Concern' },
    { value: 'ACADEMIC_PROCEDURE', label: 'Academic Procedure Complaint' },
    { value: 'EXAM_ADMINISTRATION', label: 'Examination Administration Concern' },
    { value: 'ACADEMIC_FEEDBACK', label: 'Institutional Academic Feedback' },
  ],
};

export const SUPPORT_CATEGORY_LABELS: Record<SupportCategory, string> = {
  LOGIN_ACCOUNT_ACCESS: 'Login & Account Access',
  CAMERA_MICROPHONE: 'Camera & Microphone Problems',
  EXAM_INTERRUPTION: 'Examination Interruption',
  SUBMISSION_FAILURE: 'Submission Failure',
  PLATFORM_BUG: 'Platform Bug',
  TECHNICAL_ASSISTANCE: 'General Technical Assistance',
  EXAM_FAIRNESS: 'Examination Fairness Concern',
  LECTURER_CONDUCT: 'Lecturer Conduct Concern',
  MARKING_DISPUTE: 'Marking Dispute',
  ACADEMIC_PROCEDURE: 'Academic Procedure Complaint',
  EXAM_ADMINISTRATION: 'Examination Administration Concern',
  ACADEMIC_FEEDBACK: 'Institutional Academic Feedback',
};

export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export const supportService = {
  createTicket: (payload: CreateSupportTicketPayload) =>
    api<SupportTicket>('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listMyTickets: () => api<SupportTicket[]>('/support/tickets/my'),

  listInboxTickets: (filters: InboxFilters = {}) => {
    const params = new URLSearchParams();
    if (filters.destination) params.set('destination', filters.destination);
    if (filters.category) params.set('category', filters.category);
    if (filters.status) params.set('status', filters.status);
    if (filters.search?.trim()) params.set('search', filters.search.trim());
    const qs = params.toString();
    return api<SupportTicket[]>(`/support/tickets/inbox${qs ? `?${qs}` : ''}`);
  },

  getTicket: (id: string) => api<SupportTicket>(`/support/tickets/${id}`),

  listMessages: (id: string) =>
    api<SupportTicketMessage[]>(`/support/tickets/${id}/messages`),

  addMessage: (id: string, body: string) =>
    api<SupportTicketMessage>(`/support/tickets/${id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  updateStatus: (
    id: string,
    payload: { status: SupportTicketStatus; priority?: SupportTicketPriority },
  ) =>
    api<SupportTicket>(`/support/tickets/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};
