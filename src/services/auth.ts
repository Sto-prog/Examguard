import { api } from './api';

export type UserRole = 'STUDENT' | 'LECTURER' | 'ADMIN';
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: 'ACTIVE' | 'PENDING' | 'SUSPENDED';
  institutionId: string;
  student?: { registrationNumber: string; school?: string; programme?: string; yearOfStudy: number };
  lecturer?: { staffNumber: string };
}

export interface RegisterStudentInput {
  email: string; fullName: string; registrationNumber: string; schoolId: string;
  programmeId: string; yearOfStudy: number; password: string;
}
export interface RegisterLecturerInput { email: string; fullName: string; staffNumber: string; password: string }

export const authService = {
  me: () => api<AuthUser>('/auth/me'),
  registerStudent: (data: RegisterStudentInput) => api<{ user: AuthUser }>('/auth/register/student', { method: 'POST', body: JSON.stringify(data) }),
  registerLecturer: (data: RegisterLecturerInput) => api<{ approvalRequired: boolean; user: AuthUser }>('/auth/register/lecturer', { method: 'POST', body: JSON.stringify(data) }),
  login: (role: 'student' | 'lecturer' | 'admin', identifier: string, password: string) => api<{ user: AuthUser }>(`/auth/login/${role}`, { method: 'POST', body: JSON.stringify({ identifier, password }) }),
  logout: () => api<{ success: boolean }>('/auth/logout', { method: 'POST' }),
};
