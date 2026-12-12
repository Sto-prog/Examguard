import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { AccountStatus, Role, StudentLeadershipRole, type User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { MailService } from '../mail/mail.service';
import { buildPasswordResetEmail, buildVerificationEmail } from '../mail/email-templates';
import { PrismaService } from '../prisma/prisma.service';
import { validateMustUser } from '../utils/mustValidation';
import { validateStrongPassword } from '../utils/passwordPolicy';
import { syncStudentProgression } from '../utils/studentProgression';
import { RegisterCODDto, RegisterLecturerDto, RegisterStudentDto } from './dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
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

  private getVerificationTtlMs(): number {
    const minutes = Number(this.config.get<string>('EMAIL_VERIFICATION_TTL_MINUTES', '1440'));
    const safeMinutes = Number.isFinite(minutes) && minutes >= 5 ? minutes : 1440;
    return safeMinutes * 60 * 1000;
  }

  private getPasswordResetTtlMs(): number {
    const minutes = Number(this.config.get<string>('PASSWORD_RESET_TTL_MINUTES', '30'));
    const safeMinutes = Number.isFinite(minutes) && minutes >= 5 ? minutes : 30;
    return safeMinutes * 60 * 1000;
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async institution() {
    const slug = this.config.get<string>('INSTITUTION_SLUG');
    const institution = await this.prisma.institution.findFirst({
      where: { isActive: true, ...(slug ? { slug } : {}) },
      orderBy: { createdAt: 'asc' },
    });
    if (!institution) {
      throw new ForbiddenException(
        'The institution has not been configured. Contact the system administrator.',
      );
    }
    return institution;
  }

  private assertEmailDomain(email: string, role: Role, institutionDomain?: string | null) {
    const studentDomain = this.config
      .get<string>('STUDENT_EMAIL_DOMAIN', 'students.must.ac.ke')
      .trim()
      .toLowerCase();
    const staffDomain = this.config
      .get<string>('STAFF_EMAIL_DOMAIN', institutionDomain || 'must.ac.ke')
      .trim()
      .toLowerCase();
    const requiredDomain = role === Role.STUDENT ? studentDomain : staffDomain;
    if (!email.toLowerCase().endsWith(`@${requiredDomain}`)) {
      throw new ForbiddenException(
        role === Role.STUDENT
          ? `Use your MUST student email address in the format name@${studentDomain}.`
          : `Use your official staff email address ending in @${staffDomain}.`,
      );
    }
  }

  async registerStudent(dto: RegisterStudentDto, ipAddress?: string) {
    const institution = await this.institution();
    const normalizedEmail = dto.email.trim().toLowerCase();
    this.assertEmailDomain(normalizedEmail, Role.STUDENT, institution.emailDomain);
    const normalizedRegistrationNumber = dto.registrationNumber.trim().toUpperCase();
    const leadershipRole = dto.leadershipRole ?? null;

    const passwordError = validateStrongPassword(dto.password, {
      email: normalizedEmail,
      fullName: dto.fullName,
      regNumber: normalizedRegistrationNumber,
    });
    if (passwordError) {
      throw new BadRequestException(passwordError);
    }

    const [school, programme, existing, existingRegistration, existingLeader] = await Promise.all([
      this.prisma.school.findFirst({ where: { id: dto.schoolId, institutionId: institution.id } }),
      this.prisma.programme.findFirst({
        where: { id: dto.programmeId, institutionId: institution.id, schoolId: dto.schoolId },
      }),
      this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
      this.prisma.studentProfile.findUnique({
        where: { registrationNumber: normalizedRegistrationNumber },
      }),
      leadershipRole
        ? this.prisma.studentProfile.findFirst({
            where: {
              schoolId: dto.schoolId,
              programmeId: dto.programmeId,
              yearOfStudy: dto.yearOfStudy,
              academicYear: dto.academicYear,
              semester: dto.semester,
              leadershipRole,
              user: { is: { status: { in: [AccountStatus.PENDING, AccountStatus.ACTIVE] } } },
            },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);
    if (!school || !programme) {
      throw new ForbiddenException('Select a valid school and programme from this institution.');
    }
    const mustCheck = validateMustUser({
      role: 'student',
      email: normalizedEmail,
      regNumber: normalizedRegistrationNumber,
      course: programme.name,
      programmeCode: programme.code,
      yearOfStudy: dto.yearOfStudy,
      academicYear: dto.academicYear,
    });
    if (!mustCheck.valid) {
      throw new BadRequestException(
        mustCheck.error ?? 'Invalid MUST registration number or institutional email.',
      );
    }
    if (existing || existingRegistration) {
      throw new ConflictException('The email or registration number is already registered.');
    }
    if (existingLeader) {
      throw new ConflictException(
        leadershipRole === StudentLeadershipRole.CLASS_REP
          ? 'A class representative has already applied for or been approved in this cohort. Choose Student or Assistant Representative.'
          : 'An assistant representative has already applied for or been approved in this cohort. Choose Student or Class Representative.',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const user = await this.prisma.user.create({
        data: {
          institutionId: institution.id,
          email: normalizedEmail,
          fullName: dto.fullName.trim(),
          phoneNumber: dto.phoneNumber.trim(),
          passwordHash,
          emailVerifiedAt: null,
          role: Role.STUDENT,
          status: AccountStatus.PENDING,
          student: {
            create: {
              registrationNumber: normalizedRegistrationNumber,
              schoolId: school.id,
              programmeId: programme.id,
              yearOfStudy: dto.yearOfStudy,
              academicYear: dto.academicYear,
              semester: dto.semester,
              leadershipRole,
            },
          },
        },
        include: { student: { include: { programme: { include: { school: true } } } } },
      });

      const emailVerificationRequired = this.isEmailVerificationRequired();
      const delivery = emailVerificationRequired
        ? await this.issueEmailVerification(user.id, user.email, user.fullName, ipAddress)
        : { sent: false, configured: false };

      return {
        approvalRequired: true,
        emailVerificationRequired,
        verificationEmailSent: delivery.sent,
        emailDeliveryConfigured: delivery.configured,
        user: this.safeUser(user),
      };
    } catch (error) {
      if (this.isUniqueError(error)) {
        if (leadershipRole === StudentLeadershipRole.CLASS_REP) {
          throw new ConflictException(
            'This cohort already has a class representative. Please choose another role.',
          );
        }
        if (leadershipRole === StudentLeadershipRole.CLASS_REP_ASSISTANT) {
          throw new ConflictException(
            'This cohort already has an assistant representative. Please choose another role.',
          );
        }
        throw new ConflictException('The email or registration number is already registered.');
      }
      throw error;
    }
  }

  async registerLecturer(dto: RegisterLecturerDto, ipAddress?: string) {
    const institution = await this.institution();
    const normalizedEmail = dto.email.trim().toLowerCase();
    this.assertEmailDomain(normalizedEmail, Role.LECTURER, institution.emailDomain);

    const passwordError = validateStrongPassword(dto.password, {
      email: normalizedEmail,
      fullName: dto.fullName,
    });
    if (passwordError) {
      throw new BadRequestException(passwordError);
    }

    const [school, existing, staff] = await Promise.all([
      this.prisma.school.findFirst({ where: { id: dto.schoolId, institutionId: institution.id } }),
      this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
      this.prisma.lecturerProfile.findUnique({
        where: { staffNumber: dto.staffNumber.trim().toUpperCase() },
      }),
    ]);
    if (!school) throw new ForbiddenException('Select a valid school in this institution.');
    if (existing || staff) {
      throw new ConflictException('The email or staff number is already registered.');
    }
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const user = await this.prisma.user.create({
        data: {
          institutionId: institution.id,
          email: normalizedEmail,
          fullName: dto.fullName.trim(),
          phoneNumber: dto.phoneNumber.trim(),
          passwordHash,
          emailVerifiedAt: null,
          role: Role.LECTURER,
          status: AccountStatus.PENDING,
          lecturer: {
            create: { staffNumber: dto.staffNumber.trim().toUpperCase(), schoolId: school.id },
          },
        },
      });
      const emailVerificationRequired = this.isEmailVerificationRequired();
      const delivery = emailVerificationRequired
        ? await this.issueEmailVerification(user.id, user.email, user.fullName, ipAddress)
        : { sent: false, configured: false };
      return {
        approvalRequired: true,
        emailVerificationRequired,
        verificationEmailSent: delivery.sent,
        emailDeliveryConfigured: delivery.configured,
        user: this.safeUser(user),
      };
    } catch (error) {
      if (this.isUniqueError(error)) {
        throw new ConflictException('The email or staff number is already registered.');
      }
      throw error;
    }
  }

  async registerCOD(dto: RegisterCODDto, ipAddress?: string) {
    const institution = await this.institution();
    const normalizedEmail = dto.email.trim().toLowerCase();
    this.assertEmailDomain(normalizedEmail, Role.COD, institution.emailDomain);

    const passwordError = validateStrongPassword(dto.password, {
      email: normalizedEmail,
      fullName: dto.fullName,
    });
    if (passwordError) {
      throw new BadRequestException(passwordError);
    }

    const [school, existing, staff] = await Promise.all([
      this.prisma.school.findFirst({ where: { id: dto.schoolId, institutionId: institution.id } }),
      this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
      this.prisma.cODProfile.findUnique({
        where: { staffNumber: dto.staffNumber.trim().toUpperCase() },
      }),
    ]);
    if (!school) throw new ForbiddenException('Select a valid school in this institution.');
    if (existing || staff) {
      throw new ConflictException('The email or COD staff number is already registered.');
    }
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const user = await this.prisma.user.create({
        data: {
          institutionId: institution.id,
          email: normalizedEmail,
          fullName: dto.fullName.trim(),
          phoneNumber: dto.phoneNumber.trim(),
          passwordHash,
          emailVerifiedAt: null,
          role: Role.COD,
          status: AccountStatus.PENDING,
          cod: {
            create: { staffNumber: dto.staffNumber.trim().toUpperCase(), schoolId: school.id },
          },
        },
      });
      const emailVerificationRequired = this.isEmailVerificationRequired();
      const delivery = emailVerificationRequired
        ? await this.issueEmailVerification(user.id, user.email, user.fullName, ipAddress)
        : { sent: false, configured: false };
      return {
        approvalRequired: true,
        emailVerificationRequired,
        verificationEmailSent: delivery.sent,
        emailDeliveryConfigured: delivery.configured,
        user: this.safeUser(user),
      };
    } catch (error) {
      if (this.isUniqueError(error)) {
        throw new ConflictException('The email or COD staff number is already registered.');
      }
      throw error;
    }
  }

  public async issueEmailVerification(
    userId: string,
    email: string,
    fullName: string,
    ipAddress?: string,
  ): Promise<{ sent: boolean; configured: boolean }> {
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(rawToken);
    const now = new Date();
    const ttlMs = this.getVerificationTtlMs();
    const expiresAt = new Date(now.getTime() + ttlMs);

    await this.prisma.$transaction(async (tx) => {
      await tx.emailVerificationToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      });
      await tx.emailVerificationToken.create({
        data: { userId, tokenHash, expiresAt },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'EMAIL_VERIFICATION_ISSUED',
          entityType: 'User',
          entityId: userId,
          ipAddress: ipAddress ?? null,
          metadata: { expiresAt: expiresAt.toISOString() },
        },
      });
    });

    const verifyUrl = new URL('/verify-email', this.mail.getFrontendBaseUrl());
    verifyUrl.searchParams.set('token', rawToken);
    const expiryHours = Math.max(1, Math.round(ttlMs / (60 * 60 * 1000)));

    const template = buildVerificationEmail({
      fullName,
      verifyUrl: verifyUrl.toString(),
      expiryHours,
    });

    const result = await this.mail.sendMail({
      to: email,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });

    if (!result.configured && this.config.get<string>('NODE_ENV', 'development') !== 'production') {
      this.logger.warn(
        `Mail provider unconfigured in development; verification token issued for user ${userId}. Configure SMTP_* or RESEND_API_KEY to send emails.`,
      );
    }

    return { sent: result.sent, configured: result.configured };
  }

  async verifyEmail(token: string, ipAddress?: string) {
    const cleanedToken = token.trim();
    if (!cleanedToken) {
      throw new BadRequestException({
        code: 'TOKEN_INVALID',
        message: 'This verification link is invalid or has already been used.',
      });
    }

    const tokenHash = this.hashToken(cleanedToken);
    const record = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: { id: true, emailVerifiedAt: true, role: true, status: true },
        },
      },
    });

    if (!record || record.usedAt) {
      throw new ForbiddenException({
        code: 'TOKEN_INVALID',
        message: 'This verification link is invalid or has already been used.',
      });
    }

    const now = new Date();
    if (record.expiresAt <= now) {
      throw new ForbiddenException({
        code: 'TOKEN_EXPIRED',
        message: 'This verification link has expired. Request a new verification email to continue.',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) {
        throw new ForbiddenException({
          code: 'TOKEN_INVALID',
          message: 'This verification link has already been used or has expired.',
        });
      }
      await tx.user.update({
        where: { id: record.user.id },
        data: { emailVerifiedAt: record.user.emailVerifiedAt ?? now },
      });
      await tx.emailVerificationToken.updateMany({
        where: { userId: record.user.id, id: { not: record.id }, usedAt: null },
        data: { usedAt: now },
      });
      await tx.auditLog.create({
        data: {
          userId: record.user.id,
          action: 'EMAIL_VERIFIED',
          entityType: 'User',
          entityId: record.user.id,
          ipAddress: ipAddress ?? null,
          metadata: { role: record.user.role, status: record.user.status },
        },
      });
    });

    return {
      verified: true,
      role: record.user.role,
      accountStatus: record.user.status,
      message:
        record.user.status === AccountStatus.ACTIVE
          ? 'Your email address has been verified. You can now sign in to ExamGuard.'
          : 'Your email address has been verified. Your account is now in the administrator approval queue.',
    };
  }

  async resendVerification(email: string, ipAddress?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        fullName: true,
        emailVerifiedAt: true,
        role: true,
        status: true,
      },
    });

    if (
      user &&
      !user.emailVerifiedAt &&
      user.status !== AccountStatus.REJECTED &&
      user.status !== AccountStatus.SUSPENDED &&
      user.role !== Role.ADMIN
    ) {
      await this.issueEmailVerification(user.id, user.email, user.fullName, ipAddress);
    }

    return {
      message:
        'If an unverified account exists for that email address, a fresh verification link has been sent.',
    };
  }

  async forgotPassword(email: string, ipAddress?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        fullName: true,
        status: true,
      },
    });

    if (user && user.status !== AccountStatus.REJECTED && user.status !== AccountStatus.SUSPENDED) {
      const rawToken = randomBytes(32).toString('base64url');
      const tokenHash = this.hashToken(rawToken);
      const now = new Date();
      const ttlMs = this.getPasswordResetTtlMs();
      const expiresAt = new Date(now.getTime() + ttlMs);

      await this.prisma.$transaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: now },
        });
        await tx.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash,
            expiresAt,
            requestedIp: ipAddress ?? null,
          },
        });
        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: 'PASSWORD_RESET_REQUESTED',
            entityType: 'User',
            entityId: user.id,
            ipAddress: ipAddress ?? null,
            metadata: { expiresAt: expiresAt.toISOString() },
          },
        });
      });

      const resetUrl = new URL('/reset-password', this.mail.getFrontendBaseUrl());
      resetUrl.searchParams.set('token', rawToken);
      const expiryMinutes = Math.max(5, Math.round(ttlMs / (60 * 1000)));
      const template = buildPasswordResetEmail({
        fullName: user.fullName,
        resetUrl: resetUrl.toString(),
        expiryMinutes,
      });

      this.mail.sendMailAsync({
        to: user.email,
        subject: template.subject,
        html: template.html,
        text: template.text,
      });

      if (!this.mail.isConfigured() && this.config.get<string>('NODE_ENV', 'development') !== 'production') {
        this.logger.warn(
          `Mail provider unconfigured in development; password reset token issued for user ${user.id}. Configure SMTP_* or RESEND_API_KEY to deliver reset emails.`,
        );
      }
    }

    return {
      message:
        'If an account exists with the email address provided, password reset instructions will be sent.',
    };
  }

  async resetPassword(token: string, newPassword: string, ipAddress?: string) {
    const cleanedToken = token.trim();
    if (!cleanedToken) {
      throw new BadRequestException({
        code: 'TOKEN_INVALID',
        message: 'This password reset link is invalid or has already been used.',
      });
    }

    const tokenHash = this.hashToken(cleanedToken);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            student: { select: { registrationNumber: true } },
          },
        },
      },
    });

    if (!record || record.usedAt) {
      throw new ForbiddenException({
        code: 'TOKEN_INVALID',
        message: 'This password reset link is invalid or has already been used.',
      });
    }

    const now = new Date();
    if (record.expiresAt <= now) {
      throw new ForbiddenException({
        code: 'TOKEN_EXPIRED',
        message: 'This password reset link has expired. Please request a new password reset link.',
      });
    }

    if (
      record.user.status === AccountStatus.REJECTED ||
      record.user.status === AccountStatus.SUSPENDED
    ) {
      throw new ForbiddenException(
        'This account is not eligible for password reset. Contact the institution administrator.',
      );
    }

    const passwordError = validateStrongPassword(newPassword, {
      email: record.user.email,
      fullName: record.user.fullName,
      regNumber: record.user.student?.registrationNumber,
    });
    if (passwordError) {
      throw new BadRequestException(passwordError);
    }

    const isSamePassword = await bcrypt.compare(newPassword, record.user.passwordHash);
    if (isSamePassword) {
      throw new BadRequestException(
        'Please choose a new password that is different from your current password.',
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) {
        throw new ForbiddenException({
          code: 'TOKEN_INVALID',
          message: 'This password reset link has already been used or has expired.',
        });
      }

      await tx.user.update({
        where: { id: record.user.id },
        data: {
          passwordHash,
          passwordChangedAt: now,
          tokenVersion: { increment: 1 },
        },
      });

      await tx.passwordResetToken.updateMany({
        where: { userId: record.user.id, id: { not: record.id }, usedAt: null },
        data: { usedAt: now },
      });

      await tx.auditLog.create({
        data: {
          userId: record.user.id,
          action: 'PASSWORD_RESET_COMPLETED',
          entityType: 'User',
          entityId: record.user.id,
          ipAddress: ipAddress ?? null,
          metadata: { role: record.user.role },
        },
      });
    });

    return {
      reset: true,
      role: record.user.role,
      message: 'Your password has been updated. Please sign in with your new password.',
    };
  }

  async login(role: Role, identifier: string, password: string) {
    const normalized = identifier.trim();
    let user: User | null = null;
    if (role === Role.STUDENT) {
      const profile = await this.prisma.studentProfile.findUnique({
        where: { registrationNumber: normalized.toUpperCase() },
        include: { user: true },
      });
      user = profile?.user ?? null;
    } else if (role === Role.LECTURER) {
      const profile = await this.prisma.lecturerProfile.findUnique({
        where: { staffNumber: normalized.toUpperCase() },
        include: { user: true },
      });
      user = profile?.user ?? null;
    } else if (role === Role.COD) {
      const profile = await this.prisma.cODProfile.findUnique({
        where: { staffNumber: normalized.toUpperCase() },
        include: { user: true },
      });
      user = profile?.user ?? null;
    } else {
      user = await this.prisma.user.findUnique({ where: { email: normalized.toLowerCase() } });
    }
    if (!user || user.role !== role || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid username or password.');
    }
    if (user.status === AccountStatus.REJECTED) {
      throw new ForbiddenException(
        user.rejectionReason
          ? `Your account application was rejected. Reason: ${user.rejectionReason}`
          : 'Your account application was rejected. Contact the institution administrator.',
      );
    }

    // Legacy pre-approved ACTIVE accounts created before mandatory two-stage verification
    // remain functional without falsifying emailVerifiedAt, unless a pending email-change
    // verification token is active for the user.
    const hasPendingVerificationToken =
      user.status === AccountStatus.ACTIVE && !user.emailVerifiedAt
        ? Boolean(
            await this.prisma.emailVerificationToken.findFirst({
              where: { userId: user.id, usedAt: null },
              select: { id: true },
            }),
          )
        : false;

    const requiresVerificationCheck =
      this.isEmailVerificationRequired() &&
      user.role !== Role.ADMIN &&
      !user.emailVerifiedAt &&
      (user.status === AccountStatus.PENDING || hasPendingVerificationToken);

    if (requiresVerificationCheck) {
      throw new ForbiddenException({
        code: 'EMAIL_NOT_VERIFIED',
        email: user.email,
        message:
          'Verify your email address using the link sent to your inbox before signing in.',
      });
    }

    if (user.role === Role.STUDENT) {
      await syncStudentProgression(this.prisma, user.id);
    }
    if (user.status === AccountStatus.PENDING) {
      throw new ForbiddenException({
        code: 'APPROVAL_PENDING',
        message:
          'Your email is verified, and your account is currently awaiting administrator approval.',
      });
    }
    if (user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException(
        'This account is not active. Contact the institution administrator.',
      );
    }
    return this.issueSession(user);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        student: { include: { programme: { include: { school: true } } } },
        lecturer: { include: { school: true } },
        cod: { include: { school: true } },
      },
    });
    if (!user) throw new UnauthorizedException();
    return this.safeUser(user);
  }

  private async issueSession(user: User & Record<string, any>) {
    const payload = {
      sub: user.id,
      role: user.role,
      institutionId: user.institutionId,
      tv: user.tokenVersion ?? 0,
    };
    const token = await this.jwt.signAsync(payload);
    return { token, user: this.safeUser(user) };
  }

  private safeUser(user: any) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phoneNumber: user.phoneNumber ?? null,
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      profilePictureUrl: user.profilePictureUrl ?? null,
      rejectionReason: user.rejectionReason ?? null,
      role: user.role,
      status: user.status,
      institutionId: user.institutionId,
      student: user.student
        ? {
            registrationNumber: user.student.registrationNumber,
            school: user.student.programme?.school?.name,
            programme: user.student.programme?.name,
            yearOfStudy: user.student.yearOfStudy,
            academicYear: user.student.academicYear,
            semester: user.student.semester,
            leadershipRole: user.student.leadershipRole ?? null,
          }
        : undefined,
      lecturer: user.lecturer
        ? {
            staffNumber: user.lecturer.staffNumber,
            schoolId: user.lecturer.schoolId ?? null,
            school: user.lecturer.school?.name ?? null,
          }
        : undefined,
      cod: user.cod
        ? {
            staffNumber: user.cod.staffNumber,
            schoolId: user.cod.schoolId,
            school: user.cod.school?.name ?? null,
          }
        : undefined,
    };
  }

  private isUniqueError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002'
    );
  }
}
