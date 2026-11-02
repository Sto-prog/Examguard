import { api } from './api';

export type ProctoringSeverity = 'INFO' | 'WARNING' | 'HIGH' | 'CRITICAL';
export interface ProctoringEvent {
  id: string; eventType: string; severity: ProctoringSeverity; confidence?: number | null;
  message: string; occurredAt: string; review: string;
}
export const proctoringService = {
  createEvent: (data: { attemptId: string; eventType: string; severity: ProctoringSeverity; confidence?: number; message: string; metadata?: Record<string, unknown> }) =>
    api<ProctoringEvent>('/proctoring/events', { method: 'POST', body: JSON.stringify(data) }),
  events: (attemptId: string) => api<ProctoringEvent[]>(`/proctoring/attempts/${attemptId}/events`),
};
