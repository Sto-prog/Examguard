import { api } from './api';

export interface CODLecturer {
  id: string;
  staffNumber: string;
  user: { id: string; fullName: string; email: string; phoneNumber?: string | null };
}
export interface CODProgrammeUnit {
  id: string;
  yearOfStudy: number;
  unit: { id: string; code: string; name: string };
  semester: { id: string; name: string; startsAt: string; endsAt: string; academicYear?: { id: string; name: string; startsAt: string; endsAt: string } } | null;
  lecturerAssignment: { createdAt: string; updatedAt: string; assignedByCod?: { user: { fullName: string } }; lecturer: CODLecturer; } | null;
}
export interface CODProgramme {
  id: string;
  name: string;
  code?: string | null;
  programmeUnits: CODProgrammeUnit[];
}
export interface CODStudent {
  id: string;
  registrationNumber: string;
  yearOfStudy: number;
  academicYear: number;
  semester: number;
  leadershipRole: 'CLASS_REP' | 'CLASS_REP_ASSISTANT' | null;
  user: { id: string; fullName: string; email: string; phoneNumber?: string | null };
  programme: { id: string; name: string };
}
export interface CODDashboardData {
  school: { id: string; name: string; code?: string | null };
  programmes: CODProgramme[];
  lecturers: CODLecturer[];
  students: CODStudent[];
  unassignedApprovedLecturerCount: number;
}

export type UnitPerformanceTier =
  | 'EXCELLING'
  | 'SATISFACTORY'
  | 'NEEDS_REVIEW'
  | 'CRITICAL_INTERVENTION'
  | 'UNASSIGNED'
  | 'AWAITING_EXAMS';

export type LecturerVerdict =
  | 'RETAIN_AND_RECOGNIZE'
  | 'ON_TRACK'
  | 'COACHING_REQUIRED'
  | 'REASSIGNMENT_RECOMMENDED'
  | 'NO_EXAM_DATA';

export type CodAdvisoryType =
  | 'REASSIGN_WARNING'
  | 'ACADEMIC_REVIEW'
  | 'MARKING_REMINDER'
  | 'INTEGRITY_REVIEW'
  | 'COMMENDATION';

export interface RecommendedCodAction {
  code:
    | 'REASSIGN_LECTURER'
    | 'MENTOR_AND_AUDIT'
    | 'EXPEDITE_MARKING'
    | 'TIGHTEN_INVIGILATION'
    | 'ASSIGN_LECTURER'
    | 'PREPARE_ASSESSMENT'
    | 'RETAIN_AND_RECOGNIZE';
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'POSITIVE';
  title: string;
  rationale: string;
  suggestedActionLabel: string;
  actionKind: 'REASSIGN' | 'ADVISORY' | 'NONE';
  advisoryType?: CodAdvisoryType;
  suggestedReplacementLecturer?: {
    id: string;
    fullName: string;
    staffNumber: string;
    currentUnitLoad: number;
    avgPerformanceScore: number | null;
  } | null;
}

export interface GradeDistribution {
  distinction: number;
  credit: number;
  pass: number;
  barePass: number;
  fail: number;
}

export interface CODUnitPerformance {
  programmeUnitId: string;
  programmeId: string;
  programmeName: string;
  programmeCode: string | null;
  unitId: string;
  unitCode: string;
  unitName: string;
  yearOfStudy: number;
  semesterName: string | null;
  academicYearName: string | null;
  assignedAt: string | null;
  lecturer: {
    id: string;
    staffNumber: string;
    userId: string;
    fullName: string;
    email: string;
    phoneNumber: string | null;
  } | null;
  enrolledStudents: number;
  questionBankCount: number;
  examCount: number;
  completedExamCount: number;
  cancelledExamCount: number;
  totalAttempts: number;
  gradedAttempts: number;
  pendingMarkingCount: number;
  overdueMarkingCount: number;
  terminatedAttempts: number;
  participationRate: number | null;
  meanScore: number | null;
  passRate: number | null;
  gradeDistribution: GradeDistribution;
  avgMarkingTurnaroundHours: number | null;
  highSeverityAlertsPerAttempt: number;
  performanceScore: number | null;
  statusTier: UnitPerformanceTier;
  recommendedActions: RecommendedCodAction[];
}

export interface CODLecturerPerformance {
  lecturerId: string;
  staffNumber: string;
  userId: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  assignedUnitsCount: number;
  assessedUnitsCount: number;
  totalEnrolledStudents: number;
  totalGradedAttempts: number;
  totalPendingMarking: number;
  cancelledExamsCount: number;
  overallMeanScore: number | null;
  overallPassRate: number | null;
  avgMarkingTurnaroundHours: number | null;
  compositeScore: number | null;
  verdict: LecturerVerdict;
  summaryRecommendation: string;
  units: CODUnitPerformance[];
}

export interface CODPriorityActionItem extends RecommendedCodAction {
  programmeUnitId: string;
  unitCode: string;
  unitName: string;
  programmeName: string;
  yearOfStudy: number;
  lecturerId: string | null;
  lecturerName: string;
  passRate: number | null;
  meanScore: number | null;
  gradedAttempts: number;
}

export interface CODPerformanceData {
  passMarkPercent: number;
  schoolSummary: {
    schoolName: string;
    totalUnits: number;
    assignedUnits: number;
    unassignedUnits: number;
    assessedUnits: number;
    schoolMeanScore: number | null;
    schoolPassRate: number | null;
    unitsFlaggedForReassignment: number;
    unitsNeedingReview: number;
    totalPendingMarking: number;
  };
  priorityActions: CODPriorityActionItem[];
  lecturers: CODLecturerPerformance[];
  units: CODUnitPerformance[];
}

export const codService = {
  dashboard: () => api<CODDashboardData>('/cod/me/dashboard'),
  performance: () => api<CODPerformanceData>('/cod/me/performance'),
  assignLecturer: (programmeUnitId: string, lecturerId: string) =>
    api('/cod/assignments', { method: 'POST', body: JSON.stringify({ programmeUnitId, lecturerId }) }),
  sendAdvisory: (
    lecturerId: string,
    payload: {
      programmeUnitId?: string;
      actionType: CodAdvisoryType;
      title: string;
      message: string;
    },
  ) =>
    api<{ sent: boolean; recipientName: string }>(`/cod/lecturers/${lecturerId}/advisory`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setStudentLeadership: (studentProfileId: string, leadershipRole: 'CLASS_REP' | 'CLASS_REP_ASSISTANT' | null) =>
    api(`/cod/students/${studentProfileId}/leadership`, { method: 'PATCH', body: JSON.stringify({ leadershipRole }) }),
};
