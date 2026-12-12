import { api } from './api';

export type AdminRole = 'STUDENT' | 'LECTURER' | 'COD';
export type AdminAccountStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';

export interface AdminAccount {
  id: string;
  email: string;
  fullName: string;
  phoneNumber?: string | null;
  role: AdminRole;
  status: AdminAccountStatus;
  rejectionReason?: string | null;
  emailVerifiedAt?: string | null;
  createdAt: string;
  student?: {
    registrationNumber: string;
    yearOfStudy: number;
    academicYear: number;
    semester: number;
    leadershipRole?: 'CLASS_REP' | 'CLASS_REP_ASSISTANT' | null;
    school: { id: string; name: string };
    programme: { id: string; name: string };
  };
  lecturer?: { staffNumber: string; school: { id: string; name: string } | null };
  cod?: { staffNumber: string; school: { id: string; name: string } };
  accountReviewsReceived?: { status: string; reason: string | null; academicYear: number | null; semester: number | null; yearOfStudy: number | null; schoolName: string | null; programmeName: string | null; academicYearName: string | null; semesterName: string | null; semesterStartsAt: string | null; semesterEndsAt: string | null; createdAt: string; reviewer: { fullName: string } }[];
}

export interface AdminSummary {
  pending: number;
  pendingVerified?: number;
  pendingUnverified?: number;
  approved: number;
  rejected: number;
}

export const adminService = {
  summary: () => api<AdminSummary>('/users/admin/summary'),
  accounts: () => api<AdminAccount[]>('/users/admin/accounts'),
  review: (userId: string, status: 'ACTIVE' | 'REJECTED', reason?: string) =>
    api(`/users/admin/accounts/${userId}/review`, { method: 'PATCH', body: JSON.stringify({ status, reason }) }),
  assignLecturerSchool: (userId: string, schoolId: string) =>
    api(`/users/admin/lecturers/${userId}/school`, { method: 'PATCH', body: JSON.stringify({ schoolId }) }),
};
