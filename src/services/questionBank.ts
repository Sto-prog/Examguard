import { api } from './api';

export type BankQuestionType = 'TEXT' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE';
export interface BankOption { id: string; text: string; isCorrect: boolean; position: number }
export interface BankQuestion { id: string; statement: string; type: BankQuestionType; marks: string | number; options: BankOption[]; createdAt: string; updatedAt: string }
export interface TeachingOffering {
  id: string; yearOfStudy: number;
  programme: { id: string; name: string; school: string };
  unit: { id: string; code: string; name: string };
  semester: string | null; academicYear: string | null;
}
export interface QuestionBankResponse { offering: TeachingOffering; items: BankQuestion[] }
export interface SaveBankQuestion { statement: string; type: BankQuestionType; marks: number; options: { text: string; isCorrect: boolean }[] }
export interface CreateBankExam {
  questionCount: number; totalMarks: number; title: string; instructions?: string;
  startsAt: string; endsAt: string;
}

export const questionBankService = {
  list: (programmeUnitId: string) => api<QuestionBankResponse>(`/question-bank/${programmeUnitId}`),
  create: (programmeUnitId: string, data: SaveBankQuestion) => api<BankQuestion>(`/question-bank/${programmeUnitId}`, { method: 'POST', body: JSON.stringify(data) }),
  update: (programmeUnitId: string, questionId: string, data: SaveBankQuestion) => api<BankQuestion>(`/question-bank/${programmeUnitId}/${questionId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  remove: (programmeUnitId: string, questionId: string) => api<{ success: boolean }>(`/question-bank/${programmeUnitId}/${questionId}`, { method: 'DELETE' }),
  createExam: (programmeUnitId: string, data: CreateBankExam) => api<{ exam: { id: string; title: string }; selectedQuestionCount: number; selectedTotalMarks: number }>(`/question-bank/${programmeUnitId}/create-exam`, { method: 'POST', body: JSON.stringify(data) }),
};
