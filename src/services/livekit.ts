import { api } from './api';
export interface LiveKitToken { url: string; token: string; roomName: string; identity: string; role: 'lecturer' | 'student' }
export const liveKitService = {
  token: (examId: string) => api<LiveKitToken>(`/invigilation/exams/${examId}/token`, { method: 'POST' }),
  participants: (examId: string) => api<any[]>(`/invigilation/exams/${examId}/participants`),
  mute: (examId: string, identity: string, muted: boolean) => api(`/invigilation/exams/${examId}/participants/${encodeURIComponent(identity)}/mute`, { method: 'PATCH', body: JSON.stringify({ muted }) }),
  attempts: (examId: string) => api<any[]>(`/invigilation/exams/${examId}/attempts`),
  terminate: (examId: string, studentUserId: string, reason: string) => api(`/invigilation/exams/${examId}/students/${encodeURIComponent(studentUserId)}/terminate`, { method: 'PATCH', body: JSON.stringify({ reason }) }),
  terminateExam: (examId: string, reason: string) => api<{ examId: string; status: string; terminatedAttempts: number; notifiedStudents: number; roomClosed: boolean }>(`/invigilation/exams/${examId}/terminate`, { method: 'PATCH', body: JSON.stringify({ reason }) }),
};
