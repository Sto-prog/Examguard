import { ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AccountStatus, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterLecturerDto, RegisterStudentDto } from './dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  private async institution() {
    const slug = this.config.get<string>('INSTITUTION_SLUG');
    const institution = await this.prisma.institution.findFirst({
      where: { isActive: true, ...(slug ? { slug } : {}) },
      orderBy: { createdAt: 'asc' },
    });
    if (!institution) throw new ForbiddenException('The institution has not been configured. Contact the system administrator.');
    return institution;
  }

  async registerStudent(dto: RegisterStudentDto) {
    const institution = await this.institution();
    const normalizedEmail = dto.email.trim().toLowerCase();
    if (institution.emailDomain && !normalizedEmail.endsWith(`@${institution.emailDomain.toLowerCase()}`)) {
      throw new ForbiddenException(`Use your institution email address ending in @${institution.emailDomain}.`);
    }
    const [school, programme, existing, existingRegistration] = await Promise.all([
      this.prisma.school.findFirst({ where: { id: dto.schoolId, institutionId: institution.id } }),
      this.prisma.programme.findFirst({ where: { id: dto.programmeId, institutionId: institution.id, schoolId: dto.schoolId } }),
      this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
      this.prisma.studentProfile.findUnique({ where: { registrationNumber: dto.registrationNumber.trim() } }),
    ]);
    if (!school || !programme) throw new ForbiddenException('Select a valid school and programme from this institution.');
    if (existing || existingRegistration) throw new ConflictException('The email or registration number is already registered.');

    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const user = await this.prisma.user.create({
        data: {
          institutionId: institution.id,
          email: normalizedEmail,
          fullName: dto.fullName.trim(),
          passwordHash,
          role: Role.STUDENT,
          status: AccountStatus.ACTIVE,
          student: { create: {
            registrationNumber: dto.registrationNumber.trim().toUpperCase(),
            schoolId: school.id,
            programmeId: programme.id,
            yearOfStudy: dto.yearOfStudy,
          } },
        },
        include: { student: { include: { programme: { include: { school: true } } } } },
      });
      return this.issueSession(user);
    } catch (error) {
      if (this.isUniqueError(error)) throw new ConflictException('The email or registration number is already registered.');
      throw error;
    }
  }

  async registerLecturer(dto: RegisterLecturerDto) {
    const institution = await this.institution();
    const normalizedEmail = dto.email.trim().toLowerCase();
    if (institution.emailDomain && !normalizedEmail.endsWith(`@${institution.emailDomain.toLowerCase()}`)) {
      throw new ForbiddenException(`Use your institution email address ending in @${institution.emailDomain}.`);
    }
    const [existing, staff] = await Promise.all([
      this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
      this.prisma.lecturerProfile.findUnique({ where: { staffNumber: dto.staffNumber.trim().toUpperCase() } }),
    ]);
    if (existing || staff) throw new ConflictException('The email or staff number is already registered.');
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const user = await this.prisma.user.create({
        data: {
          institutionId: institution.id,
          email: normalizedEmail,
          fullName: dto.fullName.trim(),
          passwordHash,
          role: Role.LECTURER,
          status: AccountStatus.PENDING,
          lecturer: { create: { staffNumber: dto.staffNumber.trim().toUpperCase() } },
        },
      });
      return { approvalRequired: true, user: this.safeUser(user) };
    } catch (error) {
      if (this.isUniqueError(error)) throw new ConflictException('The email or staff number is already registered.');
      throw error;
    }
  }

  async login(role: Role, identifier: string, password: string) {
    const normalized = identifier.trim();
    let user = null;
    if (role === Role.STUDENT) {
      const profile = await this.prisma.studentProfile.findUnique({ where: { registrationNumber: normalized.toUpperCase() }, include: { user: true } });
      user = profile?.user ?? null;
    } else if (role === Role.LECTURER) {
      const profile = await this.prisma.lecturerProfile.findUnique({ where: { staffNumber: normalized.toUpperCase() }, include: { user: true } });
      user = profile?.user ?? null;
    } else {
      user = await this.prisma.user.findUnique({ where: { email: normalized.toLowerCase() } });
    }
    if (!user || user.role !== role || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid username or password.');
    }
    if (user.status === AccountStatus.PENDING) throw new ForbiddenException('Your account is awaiting administrator approval.');
    if (user.status !== AccountStatus.ACTIVE) throw new ForbiddenException('This account is not active. Contact the institution administrator.');
    return this.issueSession(user);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: {
      student: { include: { programme: { include: { school: true } } } },
      lecturer: true,
    } });
    if (!user) throw new UnauthorizedException();
    return this.safeUser(user);
  }

  private async issueSession(user: any) {
    const payload = { sub: user.id, role: user.role, institutionId: user.institutionId };
    const token = await this.jwt.signAsync(payload);
    return { token, user: this.safeUser(user) };
  }

  private safeUser(user: any) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
      institutionId: user.institutionId,
      student: user.student ? {
        registrationNumber: user.student.registrationNumber,
        school: user.student.programme?.school?.name,
        programme: user.student.programme?.name,
        yearOfStudy: user.student.yearOfStudy,
      } : undefined,
      lecturer: user.lecturer ? { staffNumber: user.lecturer.staffNumber } : undefined,
    };
  }

  private isUniqueError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'P2002';
  }
}
