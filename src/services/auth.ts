import { api } from './api';

export type UserRole = 'STUDENT' | 'LECTURER' | 'COD' | 'ADMIN';
export type AccountState = 'ACTIVE' | 'PENDING' | 'REJECTED' | 'SUSPENDED';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phoneNumber?: string | null;
  role: UserRole;
  status: AccountState;
  emailVerifiedAt?: string | null;
  profilePictureUrl?: string | null;
  rejectionReason?: string | null;
  institutionId: string;
  student?: {
    registrationNumber: string;
    school?: string;
    programme?: string;
    yearOfStudy: number;
    academicYear?: number;
    semester?: number;
    leadershipRole?: 'CLASS_REP' | 'CLASS_REP_ASSISTANT' | null;
  };
  lecturer?: { staffNumber: string; schoolId?: string | null; school?: string | null };
  cod?: { staffNumber: string; schoolId: string; school?: string | null };
}

export interface RegistrationResponse {
  approvalRequired: boolean;
  emailVerificationRequired?: boolean;
  verificationEmailSent?: boolean;
  emailDeliveryConfigured?: boolean;
  user: AuthUser;
}

export interface RegisterStudentInput {
  email: string;
  fullName: string;
  phoneNumber: string;
  registrationNumber: string;
  schoolId: string;
  programmeId: string;
  yearOfStudy: number;
  academicYear: number;
  semester: number;
  leadershipRole?: 'CLASS_REP' | 'CLASS_REP_ASSISTANT' | null;
  password: string;
}
export interface RegisterLecturerInput {
  email: string;
  fullName: string;
  phoneNumber: string;
  staffNumber: string;
  schoolId: string;
  password: string;
}
export interface RegisterCODInput extends RegisterLecturerInput {}

export const authService = {
  me: () => api<AuthUser>('/auth/me'),
  registerStudent: (data: RegisterStudentInput) =>
    api<RegistrationResponse>('/auth/register/student', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  registerLecturer: (data: RegisterLecturerInput) =>
    api<RegistrationResponse>('/auth/register/lecturer', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  registerCOD: (data: RegisterCODInput) =>
    api<RegistrationResponse>('/auth/register/cod', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  login: (role: 'student' | 'lecturer' | 'cod' | 'admin', identifier: string, password: string) =>
    api<{ user: AuthUser }>(`/auth/login/${role}`, {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  verifyEmail: (token: string) =>
    api<{ verified: boolean; role?: UserRole; accountStatus?: AccountState; message: string }>(
      '/auth/verify-email',
      { method: 'POST', body: JSON.stringify({ token }) },
    ),
  resendVerification: (email: string) =>
    api<{ message: string }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  forgotPassword: (email: string) =>
    api<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  resetPassword: (token: string, password: string) =>
    api<{ reset: boolean; role?: UserRole; message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),
  logout: () => api<{ success: boolean }>('/auth/logout', { method: 'POST' }),
};
