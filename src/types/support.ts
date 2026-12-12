export type UserRole = 'STUDENT' | 'LECTURER' | 'COD' | 'ADMIN';

export type SupportDestination =
  | 'EXAMGUARD_PLATFORM_SUPPORT'
  | 'ACADEMIC_QUALITY_MUST';

export type SupportCategory =
  | 'LOGIN_ACCOUNT_ACCESS'
  | 'CAMERA_MICROPHONE'
  | 'EXAM_INTERRUPTION'
  | 'SUBMISSION_FAILURE'
  | 'PLATFORM_BUG'
  | 'TECHNICAL_ASSISTANCE'
  | 'EXAM_FAIRNESS'
  | 'LECTURER_CONDUCT'
  | 'MARKING_DISPUTE'
  | 'ACADEMIC_PROCEDURE'
  | 'EXAM_ADMINISTRATION'
  | 'ACADEMIC_FEEDBACK';

export type SupportTicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export type SupportTicketPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export interface SupportTicketMessage {
  id: string;
  ticketId: string;
  senderId: string;
  senderRole: UserRole;
  isStaffNote: boolean;
  body: string;
  createdAt: string;
  sender?: {
    id: string;
    fullName: string;
    role: UserRole;
  };
}

export interface SupportTicket {
  id: string;
  referenceNumber: string;
  subject: string;
  description: string;
  category: SupportCategory;
  destination: SupportDestination;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  examReference: string | null;
  requesterId: string;
  requesterRole: UserRole;
  institutionId: string | null;
  schoolName: string | null;
  assignedToId: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  canManage?: boolean;
  requester?: {
    id: string;
    fullName: string;
    email: string;
    role: UserRole;
  };
  assignedTo?: {
    id: string;
    fullName: string;
    role: UserRole;
  } | null;
  messages?: SupportTicketMessage[];
  _count?: {
    messages: number;
  };
}

export type HelpCategoryId =
  | 'getting-started'
  | 'student-guide'
  | 'lecturer-guide'
  | 'cod-guide'
  | 'admin-guide'
  | 'technical-support'
  | 'security-privacy'
  | 'faqs';

export interface HelpCategoryMeta {
  id: HelpCategoryId;
  title: string;
  description: string;
  roles: UserRole[];
  iconName: string;
}

export interface HelpArticleSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface HelpArticle {
  slug: string;
  title: string;
  description: string;
  category: Exclude<HelpCategoryId, 'faqs'>;
  roles: UserRole[];
  keywords: string[];
  featured?: boolean;
  recentlyUpdated?: boolean;
  lastUpdated: string;
  steps?: string[];
  sections?: HelpArticleSection[];
  warnings?: string[];
  relatedSlugs: string[];
  defaultSupportDestination?: SupportDestination;
  defaultSupportCategory?: SupportCategory;
}

export interface HelpFaq {
  id: string;
  question: string;
  answer: string;
  category: HelpCategoryId;
  roles: UserRole[];
  keywords: string[];
  relatedArticleSlugs: string[];
  supportDestination?: SupportDestination;
  supportCategory?: SupportCategory;
}
