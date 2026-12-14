import { PrismaClient } from "@prisma/client";

export function computeProgressionFromCreatedAt(
  createdAt: Date | string | null | undefined,
  now = new Date(),
  baselineYear = 1,
  baselineSemester = 1,
) {
  const safeBaseYear = Math.min(4, Math.max(1, Number(baselineYear) || 1));
  const safeBaseSem = Number(baselineSemester) === 2 ? 2 : 1;
  const start = createdAt ? new Date(createdAt) : now;
  if (Number.isNaN(start.getTime())) {
    return { yearOfStudy: safeBaseYear, semesterNumber: safeBaseSem };
  }
  let elapsedMonths =
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) elapsedMonths -= 1;
  elapsedMonths = Math.max(0, elapsedMonths);

  const elapsedSemesters = Math.floor(elapsedMonths / 6);
  const startOffset = (safeBaseYear - 1) * 2 + (safeBaseSem - 1);
  const totalSemesters = Math.min(7, startOffset + elapsedSemesters);
  const yearOfStudy = Math.min(4, Math.floor(totalSemesters / 2) + 1);
  const semesterNumber = (totalSemesters % 2) + 1;
  return { yearOfStudy, semesterNumber };
}

export async function syncStudentProgression(prisma: PrismaClient, userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { student: true },
  });
  if (!user || !user.student) return null;

  const profile = user.student as any;
  const now = new Date();

  const semesters = await (prisma as any).semester.findMany({
    where: user.institutionId ? { academicYear: { institutionId: user.institutionId } } : undefined,
    include: { academicYear: true },
    orderBy: { startsAt: "asc" },
  });

  const calendarActiveSem = semesters.find(
    (s: any) => s.startsAt && s.endsAt && new Date(s.startsAt) <= now && now <= new Date(s.endsAt),
  );

  let yearOfStudy = Math.min(4, Math.max(1, Number(profile.yearOfStudy) || 1));
  let semesterNumber = Number(profile.semester) === 2 ? 2 : 1;
  let targetSem = calendarActiveSem ?? null;

  if (calendarActiveSem) {
    const label = String(calendarActiveSem.code || calendarActiveSem.name || calendarActiveSem.title || "");
    semesterNumber = /2|two|second|\bII\b/i.test(label) ? 2 : 1;
  } else {
    const anchorDate =
      profile.updatedAt && new Date(profile.updatedAt) > new Date(user.createdAt)
        ? profile.updatedAt
        : user.createdAt;
    const computed = computeProgressionFromCreatedAt(anchorDate, now, yearOfStudy, semesterNumber);
    yearOfStudy = computed.yearOfStudy;
    semesterNumber = computed.semesterNumber;
    targetSem =
      semesters.find((s: any) => {
        const label = String(s.code || s.name || s.title || "");
        return semesterNumber === 2
          ? /2|two|second|\bII\b/i.test(label)
          : !/2|two|second|\bII\b/i.test(label);
      }) || semesters[0];
  }

  const targetSemId = targetSem?.id || null;
  const updateData: Record<string, any> = {};
  if ("yearOfStudy" in profile && profile.yearOfStudy !== yearOfStudy) updateData.yearOfStudy = yearOfStudy;
  if ("semester" in profile && typeof profile.semester === "number" && profile.semester !== semesterNumber) {
    updateData.semester = semesterNumber;
  }
  if ("semesterId" in profile && targetSemId && profile.semesterId !== targetSemId) updateData.semesterId = targetSemId;
  if ("currentSemesterId" in profile && targetSemId && profile.currentSemesterId !== targetSemId) {
    updateData.currentSemesterId = targetSemId;
  }

  if (Object.keys(updateData).length > 0) {
    await (prisma as any).studentProfile.update({ where: { id: profile.id }, data: updateData }).catch(() => {});
  }

  if (profile.programmeId && targetSemId) {
    const validUnits = await (prisma as any).programmeUnit.findMany({
      where: { programmeId: profile.programmeId, yearOfStudy, semesterId: targetSemId },
      include: { unit: true },
    });
    const validIds = new Set(validUnits.map((u: any) => u.id));
    const currentEnrollments = await (prisma as any).studentUnitEnrollment.findMany({
      where: { studentId: profile.id },
    });

    const kept = new Set<string>();
    for (const enr of currentEnrollments) {
      if (!validIds.has(enr.programmeUnitId)) {
        await (prisma as any).studentUnitEnrollment.delete({ where: { id: enr.id } }).catch(() => {});
      } else {
        kept.add(enr.programmeUnitId);
      }
    }

    for (const pu of validUnits) {
      if (!kept.has(pu.id)) {
        await (prisma as any).studentUnitEnrollment
          .create({
            data: { studentId: profile.id, programmeUnitId: pu.id, status: "CONFIRMED", confirmedAt: new Date() },
          })
          .catch(() => {});
      }
    }

    return {
      studentProfileId: profile.id,
      programmeId: profile.programmeId,
      yearOfStudy,
      semesterNumber,
      semesterId: targetSemId,
      semesterUnits: validUnits,
    };
  }

  return {
    studentProfileId: profile.id,
    programmeId: profile.programmeId,
    yearOfStudy,
    semesterNumber,
    semesterId: targetSemId,
    semesterUnits: [],
  };
}

export const syncStudentSemesterProgression = syncStudentProgression;
