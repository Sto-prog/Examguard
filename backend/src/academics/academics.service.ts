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

  async assignUnit(institutionId: string, programmeId: string, unitId: string, yearOfStudy: number, semesterId?: string) {
    const [programme, unit] = await Promise.all([
      this.prisma.programme.findFirst({ where: { id: programmeId, institutionId } }),
      this.prisma.unit.findFirst({ where: { id: unitId, institutionId } }),
    ]);
    if (!programme || !unit) throw new NotFoundException('Programme or unit not found in this institution.');
    return this.prisma.programmeUnit.upsert({
      where: { programmeId_unitId_yearOfStudy: { programmeId, unitId, yearOfStudy } },
      update: { semesterId },
      create: { programmeId, unitId, yearOfStudy, semesterId },
      include: { programme: true, unit: true, semester: true },
    });
  }
}
