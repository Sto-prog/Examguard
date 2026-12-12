import { ConflictException, ForbiddenException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AccountStatus, Role } from '@prisma/client';
import { MailService } from '../mail/mail.service';
import { buildAccountApprovalEmail, buildAccountRejectionEmail } from '../mail/email-templates';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
  ) {}

  private isEmailVerificationRequired(): boolean {
    const configured = this.config.get<string>('EMAIL_VERIFICATION_REQUIRED');
    if (configured !== undefined && configured.trim() !== '') {
      return configured.trim().toLowerCase() !== 'false';
    }
    return true;
  }

  async findMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, fullName: true, phoneNumber: true, role: true, status: true, rejectionReason: true, emailVerifiedAt: true, profilePictureUrl: true,
        student: { select: { registrationNumber: true, yearOfStudy: true, academicYear: true, semester: true, leadershipRole: true, school: { select: { id: true, name: true } }, programme: { select: { id: true, name: true, school: { select: { id: true, name: true } } } } } },
        lecturer: { select: { staffNumber: true, school: { select: { id: true, name: true } } } },
        cod: { select: { staffNumber: true, school: { select: { id: true, name: true } } } },
        accountReviewsReceived: { orderBy: { createdAt: 'desc' }, take: 5, select: { status: true, reason: true, academicYear: true, semester: true, yearOfStudy: true, schoolName: true, programmeName: true, academicYearName: true, semesterName: true, semesterStartsAt: true, semesterEndsAt: true, createdAt: true, reviewer: { select: { fullName: true } } } },
      },
    });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  async updateProfile(userId: string, input: { fullName?: string; email?: string; phoneNumber?: string; leadershipRole?: 'CLASS_REP' | 'CLASS_REP_ASSISTANT' | null }) {
    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { student: true },
    });
    if (!current) throw new NotFoundException('User account not found.');
    const data: { fullName?: string; email?: string; phoneNumber?: string | null; emailVerifiedAt?: Date | null } = {};
    if (input.fullName !== undefined) {
      const fullName = input.fullName.trim();
      if (fullName.length < 3 || fullName.length > 120) throw new BadRequestException('Full name must contain between 3 and 120 characters.');
      data.fullName = fullName;
    }
    if (input.phoneNumber !== undefined) data.phoneNumber = input.phoneNumber.trim() || null;
    const email = input.email?.trim().toLowerCase();
    if (email && email !== current.email.toLowerCase()) {
      const studentDomain = this.config.get<string>('STUDENT_EMAIL_DOMAIN', 'students.must.ac.ke').trim().toLowerCase();
      const staffDomain = this.config.get<string>('STAFF_EMAIL_DOMAIN', 'must.ac.ke').trim().toLowerCase();
      const domain = email.split('@').pop() ?? '';
      if (current.role === Role.STUDENT && domain !== studentDomain) throw new BadRequestException(`Student email must end with @${studentDomain}.`);
      if ((current.role === Role.LECTURER || current.role === Role.COD) && domain !== staffDomain) throw new BadRequestException(`Staff email must end with @${staffDomain}.`);
      const duplicate = await this.prisma.user.findFirst({ where: { email, id: { not: userId } }, select: { id: true } });
      if (duplicate) throw new ConflictException('That email address is already used by another account.');
      data.email = email;
      data.emailVerifiedAt = null;
    }
    const hasLeadershipChange = input.leadershipRole !== undefined;
    if (hasLeadershipChange && !current.student) throw new BadRequestException('Only student accounts can update a student leadership role.');

    await this.prisma.$transaction(async (tx) => {
      if (hasLeadershipChange && input.leadershipRole) {
        const student = current.student!;
        const existingRole = await tx.studentProfile.findFirst({
          where: {
            id: { not: student.id }, schoolId: student.schoolId, programmeId: student.programmeId,
            academicYear: student.academicYear, semester: student.semester, yearOfStudy: student.yearOfStudy,
            leadershipRole: input.leadershipRole,
          },
          select: { user: { select: { fullName: true } } },
        });
        if (existingRole) throw new ConflictException(`This cohort already has a ${input.leadershipRole === 'CLASS_REP' ? 'Class Representative' : 'Assistant Representative'} (${existingRole.user.fullName}). Ask your COD to change the existing assignment first.`);
      }
      if (Object.keys(data).length) await tx.user.update({ where: { id: userId }, data });
      if (hasLeadershipChange && current.student) {
        await tx.studentProfile.update({ where: { id: current.student.id }, data: { leadershipRole: input.leadershipRole ?? null } });
      }
      if (data.email) {
        await tx.notification.create({ data: {
          userId,
          type: 'ACCOUNT_EMAIL_UPDATED',
          entityType: 'User',
          entityId: userId,
          title: 'Email address updated',
          message: this.isEmailVerificationRequired() ? 'Your email address was changed. Verify the new address before signing in again.' : 'Your email address was changed. Email verification is currently bypassed in this development environment.',
        } });
      }
    });
    return this.findMe(userId);
  }

  async updateProfilePicture(userId: string, dataUrl: string) {
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
    if (!match) throw new ForbiddenException('Upload a JPEG, PNG or WebP image.');
    const mimeType = match[1];
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length || bytes.length > 3 * 1024 * 1024) throw new ForbiddenException('Profile pictures must be smaller than 3 MB.');
    const validSignature = mimeType === 'image/png'
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : mimeType === 'image/jpeg'
        ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : bytes.length > 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    if (!validSignature) throw new ForbiddenException('The image file content does not match its file type.');

    const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/png' ? 'png' : 'webp';
    const uploadsRoot = this.config.get<string>('UPLOADS_DIR') || join(process.cwd(), 'uploads');
    const profileDirectory = join(uploadsRoot, 'profiles');
    await mkdir(profileDirectory, { recursive: true });
    const filename = `${randomUUID()}.${extension}`;
    await writeFile(join(profileDirectory, filename), bytes, { flag: 'wx' });
    const profilePictureUrl = `/uploads/profiles/${filename}`;
    const user = await this.prisma.user.update({ where: { id: userId }, data: { profilePictureUrl }, select: { id: true, profilePictureUrl: true } });
    return user;
  }

  async adminSummary(institutionId: string) {
    const [counts, pendingVerified, pendingUnverified] = await Promise.all([
      this.prisma.user.groupBy({
        by: ['status'],
        where: { institutionId, role: { in: [Role.STUDENT, Role.LECTURER, Role.COD] } },
        _count: { _all: true },
      }),
      this.prisma.user.count({
        where: {
          institutionId,
          role: { in: [Role.STUDENT, Role.LECTURER, Role.COD] },
          status: AccountStatus.PENDING,
          emailVerifiedAt: { not: null },
        },
      }),
      this.prisma.user.count({
        where: {
          institutionId,
          role: { in: [Role.STUDENT, Role.LECTURER, Role.COD] },
          status: AccountStatus.PENDING,
          emailVerifiedAt: null,
        },
      }),
    ]);
    const result = {
      pending: 0,
      pendingVerified,
      pendingUnverified,
      approved: 0,
      rejected: 0,
    };
    for (const row of counts) {
      if (row.status === AccountStatus.PENDING) result.pending = row._count._all;
      if (row.status === AccountStatus.ACTIVE) result.approved = row._count._all;
      if (row.status === AccountStatus.REJECTED) result.rejected = row._count._all;
    }
    return result;
  }

  adminAccounts(institutionId: string) {
    return this.prisma.user.findMany({
      where: { institutionId, role: { in: [Role.STUDENT, Role.LECTURER, Role.COD] } },
      select: {
        id: true, email: true, fullName: true, phoneNumber: true, role: true, status: true,
        rejectionReason: true, emailVerifiedAt: true, createdAt: true,
        student: { select: {
          registrationNumber: true, yearOfStudy: true, academicYear: true, semester: true, leadershipRole: true,
          school: { select: { id: true, name: true } }, programme: { select: { id: true, name: true } },
        } },
        lecturer: { select: { staffNumber: true, school: { select: { id: true, name: true } } } },
        cod: { select: { staffNumber: true, school: { select: { id: true, name: true } } } },
        accountReviewsReceived: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, reason: true, academicYear: true, semester: true, yearOfStudy: true, schoolName: true, programmeName: true, academicYearName: true, semesterName: true, semesterStartsAt: true, semesterEndsAt: true, createdAt: true, reviewer: { select: { fullName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async reviewAccount(reviewerId: string, institutionId: string, userId: string, status: 'ACTIVE' | 'REJECTED', reason?: string) {
    if (status === 'REJECTED' && !reason?.trim()) throw new ForbiddenException('Provide a reason when rejecting an account.');
    const existing = await this.prisma.user.findFirst({
      where: { id: userId, institutionId, role: { in: [Role.STUDENT, Role.LECTURER, Role.COD] }, status: AccountStatus.PENDING },
      include: { student: { include: { school: true, programme: true } }, lecturer: { include: { school: true } }, cod: { include: { school: true } } },
    });
    if (!existing) throw new NotFoundException('Pending account not found. It may already have been reviewed.');
    if (status === 'ACTIVE' && this.isEmailVerificationRequired() && !existing.emailVerifiedAt) throw new ForbiddenException('This user must verify their email address before account approval.');
    const normalizedReason = status === 'REJECTED' ? reason!.trim() : null;
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: { id: userId, institutionId, role: { in: [Role.STUDENT, Role.LECTURER, Role.COD] }, status: AccountStatus.PENDING },
        data: { status, rejectionReason: normalizedReason },
      });
      if (!changed.count) throw new NotFoundException('Pending account not found. It may already have been reviewed.');
      const reviewDate = new Date();
      const student = existing.student;
      const lecturer = existing.lecturer;
      const schoolName = student?.school.name ?? lecturer?.school?.name ?? existing.cod?.school.name ?? null;
      const programmeName = student?.programme.name ?? null;
      const activeSemester = await tx.semester.findFirst({
        where: {
          academicYear: { institutionId },
          startsAt: { lte: reviewDate },
          endsAt: { gte: reviewDate },
        },
        include: { academicYear: { select: { name: true } } },
        orderBy: { startsAt: 'desc' },
      });
      const calendarSemesterNumber = Number(activeSemester?.name.match(/(\d+)/)?.[1] ?? NaN);
      const studentPeriodMatchesCalendar = Boolean(student && activeSemester && calendarSemesterNumber === student.semester && activeSemester.academicYear.name.includes(String(student.academicYear)));
      const academicYearName = student
        ? (studentPeriodMatchesCalendar ? activeSemester!.academicYear.name : String(student.academicYear))
        : activeSemester?.academicYear.name ?? null;
      const semesterName = student
        ? (studentPeriodMatchesCalendar ? activeSemester!.name : `Semester ${student.semester}`)
        : activeSemester?.name ?? null;
      const semesterStartsAt = activeSemester && (!student || studentPeriodMatchesCalendar) ? activeSemester.startsAt : null;
      const semesterEndsAt = activeSemester && (!student || studentPeriodMatchesCalendar) ? activeSemester.endsAt : null;
      await tx.accountReview.create({ data: {
        userId, reviewerId, status, reason: normalizedReason,
        academicYear: student?.academicYear ?? null,
        semester: student?.semester ?? null,
        yearOfStudy: student?.yearOfStudy ?? null,
        academicYearName, semesterName, semesterStartsAt, semesterEndsAt,
        schoolName, programmeName, createdAt: reviewDate,
      } });
      const periodContext = academicYearName && semesterName
        ? ` Academic period: ${semesterName}, academic year ${academicYearName}${semesterStartsAt && semesterEndsAt ? ` (${semesterStartsAt.toLocaleDateString('en-KE')} – ${semesterEndsAt.toLocaleDateString('en-KE')})` : ''}.`
        : ' The current academic period was not configured when this review was recorded.';
      const academicContext = student
        ? ` Academic context: Year ${student.yearOfStudy}, ${periodContext} Programme: ${student.programme.name}.`
        : `${periodContext}${schoolName ? ` School: ${schoolName}.` : ''}`;
      await tx.notification.create({ data: {
        userId,
        type: status === 'ACTIVE' ? 'ACCOUNT_APPROVED' : 'ACCOUNT_REJECTED',
        entityType: 'User',
        entityId: userId,
        title: status === 'ACTIVE' ? 'Account approved' : 'Account application not approved',
        message: status === 'ACTIVE'
          ? `Your ExamGuard account was approved on ${reviewDate.toLocaleString('en-KE')}.${academicContext}`
          : `Your ExamGuard account application was rejected on ${reviewDate.toLocaleString('en-KE')}.${academicContext} Reason: ${normalizedReason}`,
      } });
      if (status === 'REJECTED') {
        await tx.studentProfile.updateMany({ where: { userId }, data: { leadershipRole: null } });
      }
      return tx.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, fullName: true, role: true, status: true, rejectionReason: true },
      });
    }).then((reviewed) => {
      if (reviewed) {
        const baseUrl = this.mail.getFrontendBaseUrl();
        const roleLabel =
          reviewed.role === Role.COD
            ? 'Coordinator of Department (COD)'
            : reviewed.role === Role.LECTURER
              ? 'Lecturer'
              : 'Student';
        const loginPath =
          reviewed.role === Role.COD
            ? '/cod/login'
            : reviewed.role === Role.LECTURER
              ? '/lecturer/login'
              : '/student/login';

        if (status === 'ACTIVE') {
          const emailPayload = buildAccountApprovalEmail({
            fullName: reviewed.fullName,
            roleLabel,
            loginUrl: new URL(loginPath, baseUrl).toString(),
          });
          this.mail.sendMailAsync({
            to: reviewed.email,
            subject: emailPayload.subject,
            html: emailPayload.html,
            text: emailPayload.text,
          });
        } else if (normalizedReason) {
          const emailPayload = buildAccountRejectionEmail({
            fullName: reviewed.fullName,
            roleLabel,
            reason: normalizedReason,
            portalUrl: new URL('/', baseUrl).toString(),
          });
          this.mail.sendMailAsync({
            to: reviewed.email,
            subject: emailPayload.subject,
            html: emailPayload.html,
            text: emailPayload.text,
          });
        }
      }
      return reviewed;
    });
  }

  async setLecturerSchool(institutionId: string, userId: string, schoolId: string) {
    const [school, user] = await Promise.all([
      this.prisma.school.findFirst({ where: { id: schoolId, institutionId } }),
      this.prisma.user.findFirst({ where: { id: userId, institutionId, role: Role.LECTURER }, select: { id: true } }),
    ]);
    if (!school || !user) throw new NotFoundException('Lecturer or school not found in this institution.');
    const profile = await this.prisma.lecturerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Lecturer profile not found.');
    return this.prisma.lecturerProfile.update({ where: { userId }, data: { schoolId }, include: { school: { select: { id: true, name: true } } } });
  }

  pendingLecturers(institutionId: string) {
    return this.prisma.user.findMany({
      where: { institutionId, role: Role.LECTURER, status: AccountStatus.PENDING },
      select: { id: true, email: true, fullName: true, createdAt: true, lecturer: { select: { staffNumber: true, school: { select: { name: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  pendingStudents(institutionId: string) {
    return this.prisma.user.findMany({
      where: { institutionId, role: Role.STUDENT, status: AccountStatus.PENDING },
      select: {
        id: true, email: true, fullName: true, createdAt: true,
        student: { select: { registrationNumber: true, yearOfStudy: true, academicYear: true, semester: true, school: { select: { name: true } }, programme: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async setStudentStatus(institutionId: string, userId: string, status: 'ACTIVE' | 'SUSPENDED') {
    return this.prisma.$transaction(async (tx) => {
      if (status === 'ACTIVE' && this.isEmailVerificationRequired()) {
        const candidate = await tx.user.findFirst({ where: { id: userId, institutionId, role: Role.STUDENT, status: AccountStatus.PENDING }, select: { emailVerifiedAt: true } });
        if (!candidate?.emailVerifiedAt) throw new ForbiddenException('This student must verify their email address before approval.');
      }
      const result = await tx.user.updateMany({
        where: { id: userId, institutionId, role: Role.STUDENT, status: AccountStatus.PENDING },
        data: { status },
      });
      if (!result.count) throw new NotFoundException('Pending student account not found. It may already have been reviewed.');
      if (status === 'SUSPENDED') {
        await tx.studentProfile.updateMany({ where: { userId }, data: { leadershipRole: null } });
      }
      return tx.user.findUnique({ where: { id: userId }, select: { id: true, email: true, fullName: true, status: true } });
    });
  }

  async setLecturerStatus(institutionId: string, userId: string, status: 'ACTIVE' | 'SUSPENDED') {
    if (status === 'ACTIVE' && this.isEmailVerificationRequired()) {
      const candidate = await this.prisma.user.findFirst({ where: { id: userId, institutionId, role: Role.LECTURER }, select: { emailVerifiedAt: true } });
      if (!candidate?.emailVerifiedAt) throw new ForbiddenException('This lecturer must verify their email address before approval.');
    }
    const result = await this.prisma.user.updateMany({
      where: { id: userId, institutionId, role: Role.LECTURER },
      data: { status },
    });
    if (!result.count) throw new NotFoundException('Lecturer account not found.');
    return this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, fullName: true, status: true } });
  }
}
