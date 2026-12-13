import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AcademicsService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  private async institutionId(): Promise<string> {
    const slug = this.config.get<string>('INSTITUTION_SLUG');
    const institution = await this.prisma.institution.findFirst({ where: { isActive: true, ...(slug ? { slug } : {}) }, orderBy: { createdAt: 'asc' } });
    if (!institution) throw new NotFoundException('Institution has not been configured.');
    return institution.id;
  }

  async catalog() {
    const institutionId = await this.institutionId();
    const schools = await this.prisma.school.findMany({
      where: { institutionId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, programmes: { orderBy: { name: 'asc' }, select: { id: true, name: true, code: true } } },
    });
    return { schools };
  }

  async units(institutionId: string) {
    return this.prisma.unit.findMany({ where: { institutionId }, orderBy: { code: 'asc' }, select: { id: true, code: true, name: true } });
  }

  async programmeUnits(institutionId: string) {
    return this.prisma.programmeUnit.findMany({
      where: { programme: { institutionId } },
      include: {
        programme: { select: { id: true, name: true, school: { select: { name: true } } } },
        unit: { select: { id: true, code: true, name: true } },
        semester: { include: { academicYear: { select: { name: true, startsAt: true, endsAt: true } } } },
        lecturerAssignment: {
          include: { lecturer: { include: { user: { select: { fullName: true } } } } },
        },
      },
      orderBy: [{ programme: { name: 'asc' } }, { yearOfStudy: 'asc' }, { unit: { code: 'asc' } }],
    });
  }

  async createSchool(institutionId: string, name: string, code?: string) {
    try { return await this.prisma.school.create({ data: { institutionId, name: name.trim(), code: code?.trim() } }); }
    catch { throw new ConflictException('A school with this name may already exist.'); }
  }

  async createProgramme(institutionId: string, schoolId: string, name: string, code?: string) {
    const school = await this.prisma.school.findFirst({ where: { id: schoolId, institutionId } });
    if (!school) throw new NotFoundException('School not found.');
    try { return await this.prisma.programme.create({ data: { institutionId, schoolId, name: name.trim(), code: code?.trim() } }); }
    catch { throw new ConflictException('A programme with this name already exists in the selected school.'); }
  }

  async createUnit(institutionId: string, code: string, name: string, description?: string) {
    try { return await this.prisma.unit.create({ data: { institutionId, code: code.trim().toUpperCase(), name: name.trim(), description } }); }
    catch { throw new ConflictException('A unit with this code already exists.'); }
  }

  async academicYears(institutionId: string) {
    return this.prisma.academicYear.findMany({ where: { institutionId }, orderBy: { startsAt: 'desc' } });
  }

  async semesters(institutionId: string) {
    return this.prisma.semester.findMany({
      where: { academicYear: { institutionId } },
      include: { academicYear: { select: { id: true, name: true, isCurrent: true, startsAt: true, endsAt: true } } },
      orderBy: [{ academicYear: { startsAt: 'desc' } }, { startsAt: 'asc' }],
    });
  }

  async createAcademicYear(institutionId: string, input: { name: string; startsAt: string; endsAt: string; isCurrent?: boolean }) {
    const startsAt = new Date(input.startsAt); const endsAt = new Date(input.endsAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt) {
      throw new ConflictException('Academic year end date must be after its start date.');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (input.isCurrent) await tx.academicYear.updateMany({ where: { institutionId, isCurrent: true }, data: { isCurrent: false } });
        return tx.academicYear.create({ data: { institutionId, name: input.name.trim(), startsAt, endsAt, isCurrent: Boolean(input.isCurrent) } });
      });
    } catch { throw new ConflictException('An academic year with this name may already exist.'); }
  }

  async createSemester(institutionId: string, input: { academicYearId: string; name: string; startsAt: string; endsAt: string }) {
    const year = await this.prisma.academicYear.findFirst({ where: { id: input.academicYearId, institutionId } });
    if (!year) throw new NotFoundException('Select an academic year belonging to this institution.');
    const startsAt = new Date(input.startsAt); const endsAt = new Date(input.endsAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt) throw new ConflictException('Semester end date must be after its start date.');
    try { return await this.prisma.semester.create({ data: { academicYearId: year.id, name: input.name.trim(), startsAt, endsAt }, include: { academicYear: true } }); }
    catch { throw new ConflictException('A semester with this name already exists in the selected academic year.'); }
  }

  async deleteSchool(institutionId: string, schoolId: string) {
    const school = await this.prisma.school.findFirst({ where: { id: schoolId, institutionId }, select: { id: true, name: true } });
    if (!school) throw new NotFoundException('School not found.');
    const [programmes, students, lecturers, cods] = await Promise.all([
      this.prisma.programme.count({ where: { schoolId } }),
      this.prisma.studentProfile.count({ where: { schoolId } }),
      this.prisma.lecturerProfile.count({ where: { schoolId } }),
      this.prisma.cODProfile.count({ where: { schoolId } }),
    ]);
    if (programmes || students || lecturers || cods) throw new ConflictException(`Cannot delete ${school.name}: it is linked to ${programmes} programme(s), ${students} student(s), ${lecturers} lecturer(s) and ${cods} COD account(s). Reassign or remove those records first.`);
    await this.prisma.school.delete({ where: { id: schoolId } });
    return { success: true, deleted: school.name };
  }

  async deleteProgramme(institutionId: string, programmeId: string) {
    const programme = await this.prisma.programme.findFirst({ where: { id: programmeId, institutionId }, select: { id: true, name: true } });
    if (!programme) throw new NotFoundException('Programme not found.');
    const [students, offerings, examLinks] = await Promise.all([
      this.prisma.studentProfile.count({ where: { programmeId } }),
      this.prisma.programmeUnit.count({ where: { programmeId } }),
      this.prisma.examProgramme.count({ where: { programmeId } }),
    ]);
    if (students || offerings || examLinks) throw new ConflictException(`Cannot delete ${programme.name}: it is linked to ${students} student(s), ${offerings} programme-unit offering(s) and ${examLinks} examination(s). Reassign or archive those records first.`);
    await this.prisma.programme.delete({ where: { id: programmeId } });
    return { success: true, deleted: programme.name };
  }

  async deleteProgrammeUnit(institutionId: string, programmeUnitId: string) {
    const offering = await this.prisma.programmeUnit.findFirst({
      where: { id: programmeUnitId, programme: { institutionId } },
      include: { programme: { select: { name: true } }, unit: { select: { code: true, name: true } } },
    });
    if (!offering) throw new NotFoundException('Programme-unit mapping not found.');
    const [enrollments, exams, bankQuestions] = await Promise.all([
      this.prisma.studentUnitEnrollment.count({ where: { programmeUnitId } }),
      this.prisma.exam.count({ where: { programmeUnitId } }),
      this.prisma.questionBankItem.count({ where: { programmeUnitId } }),
    ]);
    if (enrollments || exams || bankQuestions) {
      throw new ConflictException(`Cannot remove ${offering.unit.code} from ${offering.programme.name}: it has ${enrollments} student enrollment(s), ${exams} examination(s) and ${bankQuestions} question-bank item(s). Remove or archive those dependent records first.`);
    }
    await this.prisma.programmeUnit.delete({ where: { id: programmeUnitId } });
    return { success: true, deleted: `${offering.unit.code} — ${offering.programme.name}, Year ${offering.yearOfStudy}` };
  }

  async deleteUnit(institutionId: string, unitId: string) {
    const unit = await this.prisma.unit.findFirst({ where: { id: unitId, institutionId }, select: { id: true, code: true, name: true } });
    if (!unit) throw new NotFoundException('Unit not found.');
    const [offerings, exams] = await Promise.all([
      this.prisma.programmeUnit.count({ where: { unitId } }),
      this.prisma.exam.count({ where: { unitId } }),
    ]);
    if (offerings || exams) throw new ConflictException(`Cannot delete ${unit.code} — ${unit.name}: it is linked to ${offerings} programme offering(s) and ${exams} examination(s). Remove or reassign those links first.`);
    await this.prisma.unit.delete({ where: { id: unitId } });
    return { success: true, deleted: `${unit.code} — ${unit.name}` };
  }

  async assignUnit(institutionId: string, programmeId: string, unitId: string, yearOfStudy: number, semesterId?: string) {
    const [programme, unit, semester] = await Promise.all([
      this.prisma.programme.findFirst({ where: { id: programmeId, institutionId } }),
      this.prisma.unit.findFirst({ where: { id: unitId, institutionId } }),
      semesterId ? this.prisma.semester.findFirst({ where: { id: semesterId, academicYear: { institutionId } } }) : Promise.resolve(null),
    ]);
    if (!programme || !unit) throw new NotFoundException('Programme or unit not found in this institution.');
    if (semesterId && !semester) throw new NotFoundException('Semester not found in this institution.');
    if (yearOfStudy < 1 || yearOfStudy > 4) {
      throw new ConflictException('Year of study must be between Year 1 and Year 4.');
    }
    if (semesterId) {
      const existingCount = await this.prisma.programmeUnit.count({
        where: { programmeId, yearOfStudy, semesterId, NOT: { unitId } },
      });
      if (existingCount >= 6) {
        throw new ConflictException('A programme cannot exceed 6 units per year and semester.');
      }
    }
    return this.prisma.programmeUnit.upsert({
      where: { programmeId_unitId_yearOfStudy: { programmeId, unitId, yearOfStudy } },
      update: { semesterId },
      create: { programmeId, unitId, yearOfStudy, semesterId },
      include: { programme: true, unit: true, semester: true },
    });
  }
}
