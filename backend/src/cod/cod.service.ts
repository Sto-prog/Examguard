import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AccountStatus,
  AttemptStatus,
  EnrollmentStatus,
  EventSeverity,
  ExamStatus,
  QuestionType,
  Role,
  StudentLeadershipRole,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SendLecturerAdvisoryDto } from './dto';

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
  advisoryType?: 'REASSIGN_WARNING' | 'ACADEMIC_REVIEW' | 'MARKING_REMINDER' | 'INTEGRITY_REVIEW' | 'COMMENDATION';
  suggestedReplacementLecturer?: {
    id: string;
    fullName: string;
    staffNumber: string;
    currentUnitLoad: number;
    avgPerformanceScore: number | null;
  } | null;
}

export interface GradeDistribution {
  distinction: number; // >= 70%
  credit: number;      // 60 - 69.9%
  pass: number;        // 50 - 59.9%
  barePass: number;    // 40 - 49.9%
  fail: number;        // < 40%
}

const PASS_MARK_PERCENT = 40;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

@Injectable()
export class CODService {
  constructor(private readonly prisma: PrismaService) {}

  private async profile(userId: string, institutionId: string) {
    const profile = await this.prisma.cODProfile.findFirst({
      where: { userId, user: { is: { institutionId, role: Role.COD, status: AccountStatus.ACTIVE } } },
      include: {
        school: { select: { id: true, name: true, code: true } },
        user: { select: { id: true, fullName: true } },
      },
    });
    if (!profile) throw new NotFoundException('Approved COD profile not found.');
    return profile;
  }

  async dashboard(userId: string, institutionId: string) {
    const cod = await this.profile(userId, institutionId);
    const [programmes, lecturers, students, unassignedApprovedLecturerCount] = await Promise.all([
      this.prisma.programme.findMany({
        where: { institutionId, schoolId: cod.schoolId },
        orderBy: { name: 'asc' },
        include: {
          programmeUnits: {
            orderBy: [{ yearOfStudy: 'asc' }, { semester: { name: 'asc' } }, { unit: { code: 'asc' } }],
            include: {
              unit: { select: { id: true, code: true, name: true } },
              semester: { include: { academicYear: { select: { id: true, name: true, startsAt: true, endsAt: true } } } },
              lecturerAssignment: {
                include: {
                  lecturer: { include: { user: { select: { id: true, fullName: true, email: true, phoneNumber: true } } } },
                  assignedByCod: { include: { user: { select: { fullName: true } } } },
                },
              },
            },
          },
        },
      }),
      this.prisma.lecturerProfile.findMany({
        where: {
          schoolId: cod.schoolId,
          user: { is: { institutionId, role: Role.LECTURER, status: AccountStatus.ACTIVE } },
        },
        orderBy: { user: { fullName: 'asc' } },
        select: { id: true, staffNumber: true, schoolId: true, user: { select: { id: true, fullName: true, email: true, phoneNumber: true } } },
      }),
      this.prisma.studentProfile.findMany({
        where: {
          schoolId: cod.schoolId,
          leadershipRole: { not: null },
          user: { is: { institutionId, role: Role.STUDENT, status: AccountStatus.ACTIVE } },
        },
        orderBy: [{ programme: { name: 'asc' } }, { yearOfStudy: 'asc' }, { semester: 'asc' }, { leadershipRole: 'asc' }, { user: { fullName: 'asc' } }],
        select: {
          id: true, registrationNumber: true, yearOfStudy: true, academicYear: true, semester: true, leadershipRole: true,
          user: { select: { id: true, fullName: true, email: true, phoneNumber: true } },
          programme: { select: { id: true, name: true } },
        },
      }),
      this.prisma.lecturerProfile.count({
        where: { schoolId: null, user: { is: { institutionId, role: Role.LECTURER, status: AccountStatus.ACTIVE } } },
      }),
    ]);
    return { school: cod.school, programmes, lecturers, students, unassignedApprovedLecturerCount };
  }

  async performanceAnalytics(userId: string, institutionId: string) {
    const cod = await this.profile(userId, institutionId);

    const [programmes, schoolLecturers] = await Promise.all([
      this.prisma.programme.findMany({
        where: { institutionId, schoolId: cod.schoolId },
        orderBy: { name: 'asc' },
        include: {
          programmeUnits: {
            orderBy: [{ yearOfStudy: 'asc' }, { semester: { name: 'asc' } }, { unit: { code: 'asc' } }],
            include: {
              unit: { select: { id: true, code: true, name: true } },
              semester: { include: { academicYear: { select: { id: true, name: true, startsAt: true, endsAt: true } } } },
              lecturerAssignment: {
                include: {
                  lecturer: {
                    include: {
                      user: { select: { id: true, fullName: true, email: true, phoneNumber: true } },
                    },
                  },
                },
              },
              _count: {
                select: {
                  questionBankItems: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.lecturerProfile.findMany({
        where: {
          schoolId: cod.schoolId,
          user: { is: { institutionId, role: Role.LECTURER, status: AccountStatus.ACTIVE } },
        },
        orderBy: { user: { fullName: 'asc' } },
        include: {
          user: { select: { id: true, fullName: true, email: true, phoneNumber: true } },
        },
      }),
    ]);

    const allProgrammeUnits = programmes.flatMap((prog) =>
      prog.programmeUnits.map((pu) => ({
        ...pu,
        programmeId: prog.id,
        programmeName: prog.name,
        programmeCode: prog.code ?? null,
      })),
    );

    const programmeUnitIds = allProgrammeUnits.map((pu) => pu.id);
    const unitIds = [...new Set(allProgrammeUnits.map((pu) => pu.unitId))];
    const programmeIds = programmes.map((p) => p.id);

    const [confirmedEnrollments, exams] = await Promise.all([
      programmeUnitIds.length
        ? this.prisma.studentUnitEnrollment.findMany({
            where: {
              programmeUnitId: { in: programmeUnitIds },
              status: EnrollmentStatus.CONFIRMED,
            },
            select: { programmeUnitId: true },
          })
        : Promise.resolve([] as Array<{ programmeUnitId: string }>),
      unitIds.length
        ? this.prisma.exam.findMany({
            where: {
              institutionId,
              OR: [
                { programmeUnitId: { in: programmeUnitIds } },
                {
                  programmeUnitId: null,
                  unitId: { in: unitIds },
                  programmes: { some: { programmeId: { in: programmeIds } } },
                },
              ],
            },
            include: {
              programmes: { select: { programmeId: true } },
              questions: { select: { id: true, marks: true, type: true } },
              attempts: {
                include: {
                  events: {
                    where: { severity: { in: [EventSeverity.HIGH, EventSeverity.CRITICAL] } },
                    select: { id: true },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const enrollmentCountByPuId = new Map<string, number>();
    for (const row of confirmedEnrollments) {
      enrollmentCountByPuId.set(
        row.programmeUnitId,
        (enrollmentCountByPuId.get(row.programmeUnitId) ?? 0) + 1,
      );
    }

    const now = Date.now();

    // First pass: compute raw metrics for each programme unit offering
    const rawUnitMetrics = allProgrammeUnits.map((pu) => {
      const assignedLecturer = pu.lecturerAssignment?.lecturer ?? null;
      const enrolledStudents = enrollmentCountByPuId.get(pu.id) ?? 0;

      // Match exams belonging to this programme unit (direct link or legacy unit+programme link)
      const matchingExams = exams.filter((exam) => {
        if (exam.programmeUnitId) return exam.programmeUnitId === pu.id;
        return (
          exam.unitId === pu.unitId &&
          exam.programmes.some((ep) => ep.programmeId === pu.programmeId)
        );
      });

      const activeOrCompletedExams = matchingExams.filter((e) => e.status !== ExamStatus.CANCELLED);
      const cancelledExamCount = matchingExams.filter((e) => e.status === ExamStatus.CANCELLED).length;
      const completedExamCount = matchingExams.filter((e) => e.status === ExamStatus.COMPLETED).length;

      let totalAttempts = 0;
      let gradedAttempts = 0;
      let pendingMarkingCount = 0;
      let overdueMarkingCount = 0;
      let terminatedAttempts = 0;
      let highSeverityAlerts = 0;
      let sumPercentages = 0;
      let passedCount = 0;
      let turnaroundHoursSum = 0;
      let turnaroundSamples = 0;

      const gradeDistribution: GradeDistribution = {
        distinction: 0,
        credit: 0,
        pass: 0,
        barePass: 0,
        fail: 0,
      };

      for (const exam of activeOrCompletedExams) {
        const maxMarks = exam.questions.reduce((sum, q) => sum + Number(q.marks), 0);
        const hasWrittenQuestions = exam.questions.some((q) => q.type === QuestionType.TEXT);
        const examEndedHoursAgo = (now - new Date(exam.endsAt).getTime()) / (1000 * 60 * 60);

        for (const attempt of exam.attempts) {
          if (attempt.status === AttemptStatus.IN_PROGRESS) continue;

          totalAttempts += 1;
          highSeverityAlerts += attempt.events.length;
          if (attempt.status === AttemptStatus.TERMINATED) {
            terminatedAttempts += 1;
          }

          const isFinalizedGrade =
            attempt.totalMarks !== null && (!hasWrittenQuestions || attempt.markedAt !== null);

          if (isFinalizedGrade && maxMarks > 0) {
            const pct = clamp((Number(attempt.totalMarks) / maxMarks) * 100, 0, 100);
            gradedAttempts += 1;
            sumPercentages += pct;

            if (pct >= PASS_MARK_PERCENT) passedCount += 1;
            if (pct >= 70) gradeDistribution.distinction += 1;
            else if (pct >= 60) gradeDistribution.credit += 1;
            else if (pct >= 50) gradeDistribution.pass += 1;
            else if (pct >= 40) gradeDistribution.barePass += 1;
            else gradeDistribution.fail += 1;

            if (attempt.submittedAt && attempt.markedAt) {
              const hours =
                (new Date(attempt.markedAt).getTime() - new Date(attempt.submittedAt).getTime()) /
                (1000 * 60 * 60);
              if (hours >= 0) {
                turnaroundHoursSum += hours;
                turnaroundSamples += 1;
              }
            }
          } else if (
            attempt.status === AttemptStatus.SUBMITTED ||
            attempt.status === AttemptStatus.AUTO_SUBMITTED ||
            attempt.status === AttemptStatus.UNDER_REVIEW
          ) {
            pendingMarkingCount += 1;
            if (examEndedHoursAgo > 48) {
              overdueMarkingCount += 1;
            }
          }
        }
      }

      const meanScore = gradedAttempts > 0 ? round1(sumPercentages / gradedAttempts) : null;
      const passRate = gradedAttempts > 0 ? round1((passedCount / gradedAttempts) * 100) : null;
      const participationRate =
        enrolledStudents > 0 && activeOrCompletedExams.length > 0
          ? round1(clamp((totalAttempts / (enrolledStudents * activeOrCompletedExams.length)) * 100, 0, 100))
          : null;
      const avgMarkingTurnaroundHours =
        turnaroundSamples > 0 ? round1(turnaroundHoursSum / turnaroundSamples) : null;
      const highSeverityAlertsPerAttempt =
        totalAttempts > 0 ? round1(highSeverityAlerts / totalAttempts) : 0;

      // Composite performance score (0-100) when graded results exist
      let performanceScore: number | null = null;
      if (gradedAttempts > 0 && passRate !== null && meanScore !== null) {
        const passComponent = passRate * 0.45;
        const meanComponent = meanScore * 0.35;
        const deliveryPenalty = Math.min(10, cancelledExamCount * 4 + overdueMarkingCount * 1.5);
        const deliveryComponent = Math.max(0, 10 - deliveryPenalty);
        const integrityPenalty = Math.min(10, highSeverityAlertsPerAttempt * 2.5);
        const integrityComponent = Math.max(0, 10 - integrityPenalty);
        performanceScore = round1(clamp(passComponent + meanComponent + deliveryComponent + integrityComponent, 0, 100));
      }

      return {
        programmeUnitId: pu.id,
        programmeId: pu.programmeId,
        programmeName: pu.programmeName,
        programmeCode: pu.programmeCode,
        unitId: pu.unit.id,
        unitCode: pu.unit.code,
        unitName: pu.unit.name,
        yearOfStudy: pu.yearOfStudy,
        semesterName: pu.semester?.name ?? null,
        academicYearName: pu.semester?.academicYear?.name ?? null,
        assignedAt: pu.lecturerAssignment?.updatedAt ?? pu.lecturerAssignment?.createdAt ?? null,
        lecturer: assignedLecturer
          ? {
              id: assignedLecturer.id,
              staffNumber: assignedLecturer.staffNumber,
              userId: assignedLecturer.user.id,
              fullName: assignedLecturer.user.fullName,
              email: assignedLecturer.user.email,
              phoneNumber: assignedLecturer.user.phoneNumber ?? null,
            }
          : null,
        enrolledStudents,
        questionBankCount: pu._count.questionBankItems,
        examCount: matchingExams.length,
        completedExamCount,
        cancelledExamCount,
        totalAttempts,
        gradedAttempts,
        pendingMarkingCount,
        overdueMarkingCount,
        terminatedAttempts,
        participationRate,
        meanScore,
        passRate,
        gradeDistribution,
        avgMarkingTurnaroundHours,
        highSeverityAlertsPerAttempt,
        performanceScore,
      };
    });

    // Compute preliminary lecturer scores & unit loads so we can suggest strong replacement lecturers
    const lecturerUnitLoad = new Map<string, number>();
    const lecturerScores = new Map<string, number[]>();
    for (const u of rawUnitMetrics) {
      if (!u.lecturer) continue;
      lecturerUnitLoad.set(u.lecturer.id, (lecturerUnitLoad.get(u.lecturer.id) ?? 0) + 1);
      if (u.performanceScore !== null) {
        const list = lecturerScores.get(u.lecturer.id) ?? [];
        list.push(u.performanceScore);
        lecturerScores.set(u.lecturer.id, list);
      }
    }

    const findBestReplacementLecturer = (excludeLecturerId: string) => {
      const candidates = schoolLecturers
        .filter((l) => l.id !== excludeLecturerId)
        .map((l) => {
          const scores = lecturerScores.get(l.id) ?? [];
          const avgScore = scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
          const load = lecturerUnitLoad.get(l.id) ?? 0;
          return {
            id: l.id,
            fullName: l.user.fullName,
            staffNumber: l.staffNumber,
            currentUnitLoad: load,
            avgPerformanceScore: avgScore,
          };
        })
        .sort((a, b) => {
          // Prefer proven high performers (>= 65), then lower teaching load
          const aScore = a.avgPerformanceScore ?? 62;
          const bScore = b.avgPerformanceScore ?? 62;
          if (Math.abs(bScore - aScore) >= 5) return bScore - aScore;
          return a.currentUnitLoad - b.currentUnitLoad;
        });
      return candidates[0] ?? null;
    };

    // Second pass: classify tier & build concrete COD action recommendations per unit
    const unitAnalytics = rawUnitMetrics.map((u) => {
      const actions: RecommendedCodAction[] = [];
      let statusTier: UnitPerformanceTier = 'AWAITING_EXAMS';

      if (!u.lecturer) {
        statusTier = 'UNASSIGNED';
        actions.push({
          code: 'ASSIGN_LECTURER',
          priority: 'CRITICAL',
          title: 'Allocate a lecturer immediately',
          rationale:
            u.enrolledStudents > 0
              ? `${u.enrolledStudents} confirmed student(s) are enrolled in ${u.unitCode}, but no lecturer is assigned to teach or set assessments.`
              : `${u.unitCode} (${u.programmeName}) currently has no assigned lecturer.`,
          suggestedActionLabel: 'Assign lecturer now',
          actionKind: 'REASSIGN',
        });
      } else {
        const hasReliableGrades = u.gradedAttempts >= 2 && u.passRate !== null && u.meanScore !== null;
        const severeAcademicDrop =
          hasReliableGrades && (u.passRate! < 45 || u.meanScore! < 42);
        const repeatedCancellations = u.cancelledExamCount >= 2;
        const severeMarkingNeglect = u.overdueMarkingCount >= 5;

        if (severeAcademicDrop || repeatedCancellations || severeMarkingNeglect) {
          statusTier = 'CRITICAL_INTERVENTION';
          const reasons: string[] = [];
          if (severeAcademicDrop) {
            reasons.push(
              `pass rate is ${u.passRate}% (${u.gradeDistribution.fail}/${u.gradedAttempts} failed) with a ${u.meanScore}% mean score`,
            );
          }
          if (repeatedCancellations) {
            reasons.push(`${u.cancelledExamCount} examinations were cancelled`);
          }
          if (severeMarkingNeglect) {
            reasons.push(`${u.overdueMarkingCount} submitted scripts remain unmarked >48h after exam completion`);
          }

          const replacement = findBestReplacementLecturer(u.lecturer.id);
          actions.push({
            code: 'REASSIGN_LECTURER',
            priority: 'CRITICAL',
            title: 'Consider reassigning unit to another lecturer',
            rationale: `Under ${u.lecturer.fullName}, ${reasons.join('; ')}.${
              replacement
                ? ` Suggested candidate: ${replacement.fullName} (${replacement.staffNumber}, current load: ${replacement.currentUnitLoad} unit(s)).`
                : ''
            }`,
            suggestedActionLabel: 'Reassign lecturer',
            actionKind: 'REASSIGN',
            advisoryType: 'REASSIGN_WARNING',
            suggestedReplacementLecturer: replacement,
          });
        } else if (
          hasReliableGrades &&
          (u.passRate! < 60 || u.meanScore! < 52)
        ) {
          statusTier = 'NEEDS_REVIEW';
          actions.push({
            code: 'MENTOR_AND_AUDIT',
            priority: 'HIGH',
            title: 'Schedule syllabus & assessment moderation review',
            rationale: `${u.unitCode} recorded a ${u.passRate}% pass rate and ${u.meanScore}% mean score (${u.gradeDistribution.fail} failure(s) out of ${u.gradedAttempts} graded). Review exam difficulty alignment, CAT feedback, and student remedial support before the next sitting.`,
            suggestedActionLabel: 'Send review advisory',
            actionKind: 'ADVISORY',
            advisoryType: 'ACADEMIC_REVIEW',
          });
        } else if (hasReliableGrades) {
          statusTier =
            u.passRate! >= 75 && u.meanScore! >= 60 ? 'EXCELLING' : 'SATISFACTORY';
        }

        if (u.overdueMarkingCount > 0) {
          actions.push({
            code: 'EXPEDITE_MARKING',
            priority: u.overdueMarkingCount >= 5 ? 'HIGH' : 'MEDIUM',
            title: 'Expedite pending script marking',
            rationale: `${u.pendingMarkingCount} submitted script(s) (${u.overdueMarkingCount} overdue >48h) are still awaiting grading by ${u.lecturer.fullName}.`,
            suggestedActionLabel: 'Send marking reminder',
            actionKind: 'ADVISORY',
            advisoryType: 'MARKING_REMINDER',
          });
        }

        if (u.totalAttempts >= 2 && (u.highSeverityAlertsPerAttempt >= 2.0 || u.terminatedAttempts > 0)) {
          actions.push({
            code: 'TIGHTEN_INVIGILATION',
            priority: 'MEDIUM',
            title: 'Strengthen live invigilation & proctoring setup',
            rationale: `${u.unitCode} averaged ${u.highSeverityAlertsPerAttempt} high/critical proctoring alerts per attempt (${u.terminatedAttempts} terminated). Assign a co-invigilator or audit room rules for future sittings.`,
            suggestedActionLabel: 'Send integrity advisory',
            actionKind: 'ADVISORY',
            advisoryType: 'INTEGRITY_REVIEW',
          });
        }

        if (u.examCount === 0 && u.questionBankCount === 0 && u.enrolledStudents > 0) {
          actions.push({
            code: 'PREPARE_ASSESSMENT',
            priority: 'MEDIUM',
            title: 'Prompt lecturer to populate question bank & schedule CAT/Exam',
            rationale: `${u.enrolledStudents} confirmed student(s) are enrolled in ${u.unitCode}, but ${u.lecturer.fullName} has not added question bank items or scheduled an assessment yet.`,
            suggestedActionLabel: 'Send readiness reminder',
            actionKind: 'ADVISORY',
            advisoryType: 'ACADEMIC_REVIEW',
          });
        }

        if (statusTier === 'EXCELLING' && actions.length === 0) {
          actions.push({
            code: 'RETAIN_AND_RECOGNIZE',
            priority: 'POSITIVE',
            title: 'Retain lecturer & recognize strong unit outcomes',
            rationale: `${u.lecturer.fullName} achieved a ${u.passRate}% pass rate and ${u.meanScore}% mean score across ${u.gradedAttempts} graded attempt(s) with timely marking.`,
            suggestedActionLabel: 'Send commendation',
            actionKind: 'ADVISORY',
            advisoryType: 'COMMENDATION',
          });
        }
      }

      return {
        ...u,
        statusTier,
        recommendedActions: actions,
      };
    });

    // Build per-lecturer rollup across the school
    const lecturerAnalytics = schoolLecturers.map((lect) => {
      const units = unitAnalytics.filter((u) => u.lecturer?.id === lect.id);
      const assessedUnits = units.filter((u) => u.gradedAttempts > 0);
      const totalEnrolledStudents = units.reduce((sum, u) => sum + u.enrolledStudents, 0);
      const totalGradedAttempts = units.reduce((sum, u) => sum + u.gradedAttempts, 0);
      const totalPendingMarking = units.reduce((sum, u) => sum + u.pendingMarkingCount, 0);
      const cancelledExamsCount = units.reduce((sum, u) => sum + u.cancelledExamCount, 0);

      const overallMeanScore = assessedUnits.length
        ? round1(
            assessedUnits.reduce((sum, u) => sum + (u.meanScore ?? 0) * u.gradedAttempts, 0) /
              Math.max(1, totalGradedAttempts),
          )
        : null;

      const totalPassed = units.reduce(
        (sum, u) =>
          sum +
          u.gradeDistribution.distinction +
          u.gradeDistribution.credit +
          u.gradeDistribution.pass +
          u.gradeDistribution.barePass,
        0,
      );
      const overallPassRate =
        totalGradedAttempts > 0 ? round1((totalPassed / totalGradedAttempts) * 100) : null;

      const turnaroundUnits = units.filter((u) => u.avgMarkingTurnaroundHours !== null);
      const avgMarkingTurnaroundHours = turnaroundUnits.length
        ? round1(
            turnaroundUnits.reduce((sum, u) => sum + (u.avgMarkingTurnaroundHours ?? 0), 0) /
              turnaroundUnits.length,
          )
        : null;

      const compositeScore = assessedUnits.length
        ? round1(
            assessedUnits.reduce((sum, u) => sum + (u.performanceScore ?? 0), 0) /
              assessedUnits.length,
          )
        : null;

      const criticalUnits = units.filter((u) => u.statusTier === 'CRITICAL_INTERVENTION');
      const reviewUnits = units.filter((u) => u.statusTier === 'NEEDS_REVIEW');

      let verdict: LecturerVerdict = 'NO_EXAM_DATA';
      let summaryRecommendation =
        units.length === 0
          ? 'No units assigned yet in this school.'
          : 'Assigned units have not yet produced graded examination attempts.';

      if (criticalUnits.length > 0) {
        verdict = 'REASSIGNMENT_RECOMMENDED';
        summaryRecommendation = `Immediate intervention advised on ${criticalUnits
          .map((u) => u.unitCode)
          .join(', ')}. Consider reassigning underperforming unit(s) or conducting a formal department review.`;
      } else if (reviewUnits.length > 0 || totalPendingMarking >= 5) {
        verdict = 'COACHING_REQUIRED';
        summaryRecommendation = `Monitor ${
          reviewUnits.length ? reviewUnits.map((u) => u.unitCode).join(', ') : 'marking turnaround'
        } closely; schedule syllabus/assessment moderation and clear pending scripts.`;
      } else if (compositeScore !== null && compositeScore >= 72) {
        verdict = 'RETAIN_AND_RECOGNIZE';
        summaryRecommendation = `Strong academic delivery (${overallPassRate}% pass rate, ${overallMeanScore}% mean). Retain current unit allocations.`;
      } else if (compositeScore !== null) {
        verdict = 'ON_TRACK';
        summaryRecommendation = `Satisfactory delivery across ${assessedUnits.length} assessed unit(s). Maintain regular assessment and marking cadence.`;
      }

      return {
        lecturerId: lect.id,
        staffNumber: lect.staffNumber,
        userId: lect.user.id,
        fullName: lect.user.fullName,
        email: lect.user.email,
        phoneNumber: lect.user.phoneNumber ?? null,
        assignedUnitsCount: units.length,
        assessedUnitsCount: assessedUnits.length,
        totalEnrolledStudents,
        totalGradedAttempts,
        totalPendingMarking,
        cancelledExamsCount,
        overallMeanScore,
        overallPassRate,
        avgMarkingTurnaroundHours,
        compositeScore,
        verdict,
        summaryRecommendation,
        units,
      };
    });

    // Sort lecturers: critical interventions first, then coaching, then by composite score descending
    const verdictRank: Record<LecturerVerdict, number> = {
      REASSIGNMENT_RECOMMENDED: 0,
      COACHING_REQUIRED: 1,
      ON_TRACK: 2,
      RETAIN_AND_RECOGNIZE: 3,
      NO_EXAM_DATA: 4,
    };
    lecturerAnalytics.sort((a, b) => {
      if (verdictRank[a.verdict] !== verdictRank[b.verdict]) {
        return verdictRank[a.verdict] - verdictRank[b.verdict];
      }
      return (b.compositeScore ?? -1) - (a.compositeScore ?? -1);
    });

    const assessedUnitsAll = unitAnalytics.filter((u) => u.gradedAttempts > 0);
    const totalSchoolGraded = assessedUnitsAll.reduce((sum, u) => sum + u.gradedAttempts, 0);
    const totalSchoolPassed = assessedUnitsAll.reduce(
      (sum, u) =>
        sum +
        u.gradeDistribution.distinction +
        u.gradeDistribution.credit +
        u.gradeDistribution.pass +
        u.gradeDistribution.barePass,
      0,
    );

    const schoolSummary = {
      schoolName: cod.school.name,
      totalUnits: unitAnalytics.length,
      assignedUnits: unitAnalytics.filter((u) => u.lecturer !== null).length,
      unassignedUnits: unitAnalytics.filter((u) => u.lecturer === null).length,
      assessedUnits: assessedUnitsAll.length,
      schoolMeanScore: totalSchoolGraded
        ? round1(
            assessedUnitsAll.reduce((sum, u) => sum + (u.meanScore ?? 0) * u.gradedAttempts, 0) /
              totalSchoolGraded,
          )
        : null,
      schoolPassRate: totalSchoolGraded
        ? round1((totalSchoolPassed / totalSchoolGraded) * 100)
        : null,
      unitsFlaggedForReassignment: unitAnalytics.filter(
        (u) => u.statusTier === 'CRITICAL_INTERVENTION',
      ).length,
      unitsNeedingReview: unitAnalytics.filter((u) => u.statusTier === 'NEEDS_REVIEW').length,
      totalPendingMarking: unitAnalytics.reduce((sum, u) => sum + u.pendingMarkingCount, 0),
    };

    // Priority action queue across the whole school
    const priorityActions = unitAnalytics
      .flatMap((u) =>
        u.recommendedActions
          .filter((a) => a.priority !== 'POSITIVE')
          .map((action) => ({
            programmeUnitId: u.programmeUnitId,
            unitCode: u.unitCode,
            unitName: u.unitName,
            programmeName: u.programmeName,
            yearOfStudy: u.yearOfStudy,
            lecturerId: u.lecturer?.id ?? null,
            lecturerName: u.lecturer?.fullName ?? 'Unassigned',
            passRate: u.passRate,
            meanScore: u.meanScore,
            gradedAttempts: u.gradedAttempts,
            ...action,
          })),
      )
      .sort((a, b) => {
        const rank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, POSITIVE: 3 };
        return rank[a.priority] - rank[b.priority];
      });

    return {
      passMarkPercent: PASS_MARK_PERCENT,
      schoolSummary,
      priorityActions,
      lecturers: lecturerAnalytics,
      units: unitAnalytics,
    };
  }

  async sendLecturerAdvisory(
    userId: string,
    institutionId: string,
    lecturerId: string,
    dto: SendLecturerAdvisoryDto,
  ) {
    const cod = await this.profile(userId, institutionId);
    const lecturer = await this.prisma.lecturerProfile.findFirst({
      where: {
        id: lecturerId,
        schoolId: cod.schoolId,
        user: { is: { institutionId, role: Role.LECTURER, status: AccountStatus.ACTIVE } },
      },
      include: { user: { select: { id: true, fullName: true } } },
    });
    if (!lecturer) {
      throw new NotFoundException('Lecturer not found in your school.');
    }

    let unitPrefix = '';
    if (dto.programmeUnitId) {
      const pu = await this.prisma.programmeUnit.findFirst({
        where: { id: dto.programmeUnitId, programme: { schoolId: cod.schoolId } },
        include: { unit: true, programme: true },
      });
      if (pu) {
        unitPrefix = `[${pu.unit.code} · ${pu.programme.name}] `;
      }
    }

    await this.prisma.notification.create({
      data: {
        userId: lecturer.user.id,
        type: 'COD_ADVISORY',
        entityType: dto.programmeUnitId ? 'ProgrammeUnit' : 'LecturerProfile',
        entityId: dto.programmeUnitId ?? lecturer.id,
        metadata: dto.programmeUnitId ? { programmeUnitId: dto.programmeUnitId } : undefined,
        title: `COD Advisory: ${dto.title.trim()}`,
        message: `${unitPrefix}${dto.message.trim()} — Sent by ${cod.user.fullName} (Coordinator of Department, ${cod.school.name}).`,
      },
    });

    return {
      sent: true,
      recipientName: lecturer.user.fullName,
    };
  }

  async assignLecturer(userId: string, institutionId: string, programmeUnitId: string, lecturerId: string) {
    const cod = await this.profile(userId, institutionId);
    const [programmeUnit, lecturer] = await Promise.all([
      this.prisma.programmeUnit.findUnique({
        where: { id: programmeUnitId },
        include: {
          programme: { select: { id: true, name: true, schoolId: true, institutionId: true } },
          unit: { select: { code: true, name: true } },
          semester: { include: { academicYear: { select: { name: true } } } },
          lecturerAssignment: { include: { lecturer: { select: { id: true, userId: true } } } },
        },
      }),
      this.prisma.lecturerProfile.findFirst({
        where: {
          id: lecturerId,
          schoolId: cod.schoolId,
          user: { is: { institutionId, role: Role.LECTURER, status: AccountStatus.ACTIVE } },
        },
        select: { id: true, userId: true, user: { select: { fullName: true } } },
      }),
    ]);
    if (!programmeUnit || programmeUnit.programme.institutionId !== institutionId || programmeUnit.programme.schoolId !== cod.schoolId) {
      throw new ForbiddenException('This programme unit does not belong to your school.');
    }
    if (!lecturer) throw new ForbiddenException('No approved lecturer is affiliated with your school. Ask the administrator to verify the lecturer\'s school affiliation.');

    return this.prisma.$transaction(async (tx) => {
      const previousLecturerId = programmeUnit.lecturerAssignment?.lecturer.id ?? null;
      const assignment = await tx.programmeUnitLecturer.upsert({
        where: { programmeUnitId },
        update: { lecturerId, assignedByCodId: cod.id },
        create: { programmeUnitId, lecturerId, assignedByCodId: cod.id },
        include: {
          lecturer: { include: { user: { select: { id: true, fullName: true, email: true, phoneNumber: true } } } },
          programmeUnit: { include: { programme: true, unit: true, semester: { include: { academicYear: true } } } },
        },
      });

      const unitLabel = `${programmeUnit.unit.code} — ${programmeUnit.unit.name}`;
      const programmeLabel = programmeUnit.programme.name;
      const semesterLabel = programmeUnit.semester?.name ? `, ${programmeUnit.semester.name}` : '';
      const academicYearLabel = programmeUnit.semester?.academicYear?.name ? `, Academic year ${programmeUnit.semester.academicYear.name}` : '';
      const semesterDates = programmeUnit.semester ? ` (${programmeUnit.semester.startsAt.toLocaleDateString('en-KE')} – ${programmeUnit.semester.endsAt.toLocaleDateString('en-KE')})` : '';
      const detail = `${unitLabel} for ${programmeLabel}, Year ${programmeUnit.yearOfStudy}${semesterLabel}${academicYearLabel}${semesterDates}.`;

      if (previousLecturerId && previousLecturerId !== lecturer.id) {
        const previous = await tx.lecturerProfile.findUnique({ where: { id: previousLecturerId }, select: { userId: true } });
        if (previous) {
          await tx.notification.create({ data: {
            userId: previous.userId,
            type: 'TEACHING_ALLOCATION_UPDATED',
            entityType: 'ProgrammeUnit',
            entityId: programmeUnit.id,
            metadata: { programmeUnitId: programmeUnit.id, unitCode: programmeUnit.unit.code },
            title: 'Teaching allocation updated',
            message: `The teaching allocation for ${detail} has been reassigned. It is no longer listed under your teaching allocations.`,
          } });
        }
      }

      if (previousLecturerId !== lecturer.id) {
        await tx.notification.create({ data: {
          userId: lecturer.userId,
          type: 'TEACHING_ALLOCATION_ASSIGNED',
          entityType: 'ProgrammeUnit',
          entityId: programmeUnit.id,
          metadata: { programmeUnitId: programmeUnit.id, unitCode: programmeUnit.unit.code },
          title: 'New teaching assignment',
          message: `You have been assigned to teach ${detail} Assigned on ${new Date().toLocaleString('en-KE')}. Your Coordinator of Department has updated your teaching allocations.`,
        } });
      }
      return assignment;
    });
  }

  async setStudentLeadership(userId: string, institutionId: string, studentProfileId: string, leadershipRole: StudentLeadershipRole | null) {
    const cod = await this.profile(userId, institutionId);
    const student = await this.prisma.studentProfile.findFirst({
      where: { id: studentProfileId, schoolId: cod.schoolId, user: { is: { institutionId, role: Role.STUDENT, status: AccountStatus.ACTIVE } } },
      select: { id: true, schoolId: true, programmeId: true, academicYear: true, semester: true, yearOfStudy: true },
    });
    if (!student) throw new NotFoundException('Student not found in your school.');

    return this.prisma.$transaction(async (tx) => {
      if (leadershipRole) {
        await tx.studentProfile.updateMany({
          where: {
            id: { not: student.id },
            schoolId: student.schoolId,
            programmeId: student.programmeId,
            academicYear: student.academicYear,
            semester: student.semester,
            yearOfStudy: student.yearOfStudy,
            leadershipRole,
          },
          data: { leadershipRole: null },
        });
      }
      return tx.studentProfile.update({
        where: { id: student.id },
        data: { leadershipRole },
        select: { id: true, leadershipRole: true, registrationNumber: true },
      });
    });
  }
}
