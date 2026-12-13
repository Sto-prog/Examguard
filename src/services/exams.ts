import { api, API_BASE_URL } from './api';
import { type EncryptedQuestionEnvelope, signExamRequest } from '../security/webCrypto';

export interface UnitItem { id: string; code: string; name: string }
export interface ProgrammeItem { id: string; name: string; code?: string | null }
export interface SchoolItem { id: string; name: string; programmes: ProgrammeItem[] }
export interface Catalog { schools: SchoolItem[] }
export interface AcademicYearItem { id: string; name: string; isCurrent: boolean; startsAt: string; endsAt: string }
export interface AcademicSemester { id: string; name: string; startsAt: string; endsAt: string; academicYear: { id: string; name: string; isCurrent: boolean; startsAt: string; endsAt: string } }
export interface AcademicProgrammeUnit { id: string; yearOfStudy: number; programme: { id: string; name: string; school: { name: string } }; unit: UnitItem; semester: { id: string; name: string; startsAt: string; endsAt: string; academicYear: { name: string; startsAt: string; endsAt: string } } | null; lecturerAssignment: { lecturer: { user: { fullName: string } } } | null }
export interface LecturerExamAssignment {
  programmeUnitId: string;
  unit: UnitItem;
  programme: { id: string; name: string; schoolName: string };
  yearOfStudy: number;
  semester: string | null;
}
export interface LecturerExamCreationOptions { units: UnitItem[]; assignments: LecturerExamAssignment[] }
export interface PendingStudent {
  id: string;
  email: string;
  fullName: string;
  createdAt: string;
  student?: {
    registrationNumber: string;
    yearOfStudy: number;
    school?: { name: string };
    programme?: { name: string };
  };
}
export interface StudentUnit {
  programmeUnitId: string;
  unit: UnitItem;
  semester: { id: string; name: string } | null;
  status: string;
}
export interface ExamSummary {
  id: string; title: string; startsAt: string; endsAt: string; durationMinutes: number;
  status: string; displayStatus?: string; requiresPasscode?: boolean; unit: UnitItem;
  attempt?: { id: string; status: string; startedAt: string; submittedAt?: string | null } | null;
}
export interface ExamQuestion {
  id: string; statement: string; type: 'TEXT' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE'; marks: string | number;
  position: number; options: { id: string; text: string; position: number }[];
}

export interface StudentResult {
  attemptId: string; examId: string; examTitle: string; unit: UnitItem; status: string; submittedAt: string | null; markedAt: string | null; resultPublished: boolean; markingStatus: 'PUBLISHED' | 'PENDING_MARKING' | 'PROCESSING'; totalMarks: number | null; maximumMarks: number; percentage: number | null; pendingWrittenQuestions: number;
}

export interface StudentExamReviewOption {
  id: string;
  text: string;
  position: number;
  isCorrect: boolean;
  isSelected: boolean;
}

export interface StudentExamReviewQuestion {
  id: string;
  position: number;
  type: 'TEXT' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE';
  statement: string;
  maxMarks: number;
  awardedMarks: number;
  feedback: string | null;
  studentAnswerText: string | null;
  selectedOptionIds: string[];
  isCorrect: boolean | null;
  options: StudentExamReviewOption[];
}

export interface StudentExamReview {
  attemptId: string;
  examId: string;
  examTitle: string;
  unit: UnitItem;
  status: string;
  submittedAt: string | null;
  markedAt: string | null;
  markedBy: string | null;
  totalMarks: number;
  maximumMarks: number;
  percentage: number | null;
  breakdown: {
    objectiveAwarded: number;
    objectiveMax: number;
    writtenAwarded: number;
    writtenMax: number;
  };
  questions: StudentExamReviewQuestion[];
}

export interface AttemptSessionKeys {
  examId: string;
  attemptId: string;
  aesKeyBase64: string;
  hmacKeyBase64: string;
  expiresAt: string;
}

export interface AttemptPayload {
  id: string; status: string; startedAt: string; deadline: string; remainingSeconds: number; totalMarks?: string | number | null; markedAt?: string | null;
  exam: { id: string; title: string; instructions?: string | null; durationMinutes: number; unit: UnitItem; questions: ExamQuestion[] };
  answers: { questionId: string; answerText?: string | null; selectedOptionIds: string[] }[];
}

export const examService = {
  catalog: () => api<Catalog>('/academics/catalog'),
  studentDashboard: () => api<{ profile: unknown; confirmedUnitCount: number; upcomingExams: ExamSummary[] }>('/students/me/dashboard'),
  studentUnits: () => api<StudentUnit[]>('/students/me/units'),
  confirmUnits: (programmeUnitIds: string[]) => api<StudentUnit[]>('/students/me/units/confirm', { method: 'POST', body: JSON.stringify({ programmeUnitIds }) }),
  studentExams: () => api<ExamSummary[]>('/students/me/exams'),
  studentResults: () => api<StudentResult[]>('/students/me/results'),
  studentExamReview: (attemptId: string) => api<StudentExamReview>(`/students/me/results/${attemptId}/review`),
  examCreationOptions: () => api<LecturerExamCreationOptions>('/examinations/creation-options'),
  createExam: (data: unknown) => api('/examinations', { method: 'POST', body: JSON.stringify(data) }),
  lecturerDashboard: () => api<{ totalAssignments: number; ongoingCount: number; exams: ExamSummary[]; unitAssignments: any[]; notifications: { id: string; title: string; message: string; readAt: string | null; createdAt: string }[] }>('/lecturers/me/dashboard'),
  lecturerAssignments: () => api<any[]>('/lecturers/me/assignments'),
  markingExams: () => api<any[]>('/examinations/marking'),
  examSubmissions: (examId: string) => api<any>(`/examinations/${examId}/submissions`),
  markSubmission: (examId: string, attemptId: string, answers: { questionId: string; awardedMarks: number; feedback?: string }[]) => api<any>(`/examinations/${examId}/submissions/${attemptId}/mark`, { method: 'PATCH', body: JSON.stringify({ answers }) }),
  startAttempt: (examId: string, passcode?: string) => api<AttemptPayload>(`/attempts/exams/${examId}/start`, { method: 'POST', body: JSON.stringify(passcode ? { passcode } : {}) }),
  sessionKeys: (attemptId: string, passcode?: string) => api<AttemptSessionKeys>(`/attempts/${attemptId}/session-keys`, { method: 'POST', body: JSON.stringify(passcode ? { passcode } : {}) }),
  encryptedQuestionAt: async (attemptId: string, index: number, hmacKey: CryptoKey, sequence: number) => {
    const route = `/attempts/${attemptId}/questions/${index}`;
    const fullApiPath = `${new URL(API_BASE_URL, window.location.origin).pathname}${route}`;
    const headers = await signExamRequest(hmacKey, {
      method: 'GET',
      fullApiPath,
      attemptId,
      sequence,
    });
    return api<EncryptedQuestionEnvelope>(route, { headers });
  },
  getAttempt: (attemptId: string) => api<AttemptPayload>(`/attempts/${attemptId}`),
  saveAnswer: async (
    attemptId: string,
    data: { questionId: string; answerText?: string; selectedOptionIds?: string[] },
    signing?: { hmacKey: CryptoKey; sequence: number },
  ) => {
    const route = `/attempts/${attemptId}/answers`;
    const bodyString = JSON.stringify(data);
    const headers = signing
      ? await signExamRequest(signing.hmacKey, {
          method: 'PATCH',
          fullApiPath: `${new URL(API_BASE_URL, window.location.origin).pathname}${route}`,
          attemptId,
          sequence: signing.sequence,
          bodyString,
        })
      : undefined;
    return api(route, { method: 'PATCH', body: bodyString, headers });
  },
  submitAttempt: async (attemptId: string, signing?: { hmacKey: CryptoKey; sequence: number }) => {
    const route = `/attempts/${attemptId}/submit`;
    const headers = signing
      ? await signExamRequest(signing.hmacKey, {
          method: 'POST',
          fullApiPath: `${new URL(API_BASE_URL, window.location.origin).pathname}${route}`,
          attemptId,
          sequence: signing.sequence,
        })
      : undefined;
    return api<{ id: string; status: string; submittedAt: string }>(route, { method: 'POST', headers });
  },
  examReport: (examId: string) => api<any>(`/reports/exams/${examId}`),
  releaseExam: (examId: string) => api(`/examinations/${examId}/release`, { method: 'PATCH' }),
  shareExamPasscode: (examId: string) => api<{ examId: string; accessKey: string; sharedCount: number; recipients: { userId: string; fullName: string; registrationNumber: string }[]; sharedAt: string }>(`/examinations/${examId}/share-passcode`, { method: 'POST' }),
  units: () => api<UnitItem[]>('/academics/units'),
  programmeUnits: () => api<AcademicProgrammeUnit[]>('/academics/programme-units'),
  semesters: () => api<AcademicSemester[]>('/academics/semesters'),
  academicYears: () => api<AcademicYearItem[]>('/academics/academic-years'),
  createAcademicYear: (data: { name: string; startsAt: string; endsAt: string; isCurrent?: boolean }) => api('/academics/academic-years', { method: 'POST', body: JSON.stringify(data) }),
  createSemester: (data: { academicYearId: string; name: string; startsAt: string; endsAt: string }) => api('/academics/semesters', { method: 'POST', body: JSON.stringify(data) }),
  pendingLecturers: () => api<any[]>('/users/admin/pending-lecturers'),
  approveLecturer: (userId: string) => api(`/users/admin/lecturers/${userId}/approve`, { method: 'PATCH' }),
  pendingStudents: () => api<PendingStudent[]>('/users/admin/pending-students'),
  approveStudent: (userId: string) => api(`/users/admin/students/${userId}/approve`, { method: 'PATCH' }),
  createSchool: (name: string, code?: string) => api('/academics/schools', { method: 'POST', body: JSON.stringify({ name, code }) }),
  createProgramme: (schoolId: string, name: string, code?: string) => api('/academics/programmes', { method: 'POST', body: JSON.stringify({ schoolId, name, code }) }),
  createUnit: (code: string, name: string, description?: string) => api('/academics/units', { method: 'POST', body: JSON.stringify({ code, name, description }) }),
  assignUnit: (programmeId: string, unitId: string, yearOfStudy: number, semesterId?: string) => api('/academics/programme-units', { method: 'POST', body: JSON.stringify({ programmeId, unitId, yearOfStudy, semesterId }) }),
  deleteProgrammeUnit: (programmeUnitId: string) => api(`/academics/programme-units/${programmeUnitId}`, { method: 'DELETE' }),
  deleteSchool: (schoolId: string) => api(`/academics/schools/${schoolId}`, { method: 'DELETE' }),
  deleteProgramme: (programmeId: string) => api(`/academics/programmes/${programmeId}`, { method: 'DELETE' }),
  deleteUnit: (unitId: string) => api(`/academics/units/${unitId}`, { method: 'DELETE' }),
};
