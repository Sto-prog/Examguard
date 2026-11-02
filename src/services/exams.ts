import { api } from './api';

export interface UnitItem { id: string; code: string; name: string }
export interface ProgrammeItem { id: string; name: string; code?: string | null }
export interface SchoolItem { id: string; name: string; programmes: ProgrammeItem[] }
export interface Catalog { schools: SchoolItem[] }
export interface StudentUnit {
  programmeUnitId: string;
  unit: UnitItem;
  semester: { id: string; name: string } | null;
  status: string;
}
export interface ExamSummary {
  id: string; title: string; startsAt: string; endsAt: string; durationMinutes: number;
  status: string; displayStatus?: string; unit: UnitItem;
  attempt?: { id: string; status: string; startedAt: string; submittedAt?: string | null } | null;
}
export interface ExamQuestion {
  id: string; statement: string; type: 'TEXT' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE'; marks: string | number;
  position: number; options: { id: string; text: string; position: number }[];
}
export interface AttemptPayload {
  id: string; status: string; startedAt: string; deadline: string; remainingSeconds: number;
  exam: { id: string; title: string; instructions?: string | null; durationMinutes: number; unit: UnitItem; questions: ExamQuestion[] };
  answers: { questionId: string; answerText?: string | null; selectedOptionIds: string[] }[];
}

export const examService = {
  catalog: () => api<Catalog>('/academics/catalog'),
  studentDashboard: () => api<{ profile: unknown; confirmedUnitCount: number; upcomingExams: ExamSummary[] }>('/students/me/dashboard'),
  studentUnits: () => api<StudentUnit[]>('/students/me/units'),
  confirmUnits: (programmeUnitIds: string[]) => api<StudentUnit[]>('/students/me/units/confirm', { method: 'POST', body: JSON.stringify({ programmeUnitIds }) }),
  studentExams: () => api<ExamSummary[]>('/students/me/exams'),
  createExam: (data: unknown) => api('/examinations', { method: 'POST', body: JSON.stringify(data) }),
  lecturerDashboard: () => api<{ totalAssignments: number; ongoingCount: number; exams: ExamSummary[] }>('/lecturers/me/dashboard'),
  lecturerAssignments: () => api<any[]>('/lecturers/me/assignments'),
  startAttempt: (examId: string) => api<AttemptPayload>(`/attempts/exams/${examId}/start`, { method: 'POST' }),
  getAttempt: (attemptId: string) => api<AttemptPayload>(`/attempts/${attemptId}`),
  saveAnswer: (attemptId: string, data: { questionId: string; answerText?: string; selectedOptionIds?: string[] }) => api(`/attempts/${attemptId}/answers`, { method: 'PATCH', body: JSON.stringify(data) }),
  submitAttempt: (attemptId: string) => api<{ id: string; status: string; submittedAt: string }>(`/attempts/${attemptId}/submit`, { method: 'POST' }),
  examReport: (examId: string) => api<any>(`/reports/exams/${examId}`),
  releaseExam: (examId: string) => api(`/examinations/${examId}/release`, { method: 'PATCH' }),
  units: () => api<UnitItem[]>('/academics/units'),
  pendingLecturers: () => api<any[]>('/users/admin/pending-lecturers'),
  approveLecturer: (userId: string) => api(`/users/admin/lecturers/${userId}/approve`, { method: 'PATCH' }),
  createSchool: (name: string, code?: string) => api('/academics/schools', { method: 'POST', body: JSON.stringify({ name, code }) }),
  createProgramme: (schoolId: string, name: string, code?: string) => api('/academics/programmes', { method: 'POST', body: JSON.stringify({ schoolId, name, code }) }),
  createUnit: (code: string, name: string, description?: string) => api('/academics/units', { method: 'POST', body: JSON.stringify({ code, name, description }) }),
  assignUnit: (programmeId: string, unitId: string, yearOfStudy: number) => api('/academics/programme-units', { method: 'POST', body: JSON.stringify({ programmeId, unitId, yearOfStudy }) }),
};
