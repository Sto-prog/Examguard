import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  Role,
  SupportCategory,
  SupportDestination,
  SupportTicketPriority,
  SupportTicketStatus,
} from '@prisma/client';
import { randomInt } from 'node:crypto';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSupportTicketDto } from './dto/create-support-ticket.dto';
import { CreateTicketMessageDto } from './dto/create-ticket-message.dto';
import { ListInboxTicketsDto } from './dto/list-inbox-tickets.dto';
import { UpdateTicketStatusDto } from './dto/update-ticket-status.dto';

const PLATFORM_CATEGORIES = new Set<SupportCategory>([
  SupportCategory.LOGIN_ACCOUNT_ACCESS,
  SupportCategory.CAMERA_MICROPHONE,
  SupportCategory.EXAM_INTERRUPTION,
  SupportCategory.SUBMISSION_FAILURE,
  SupportCategory.PLATFORM_BUG,
  SupportCategory.TECHNICAL_ASSISTANCE,
]);

const ACADEMIC_QUALITY_CATEGORIES = new Set<SupportCategory>([
  SupportCategory.EXAM_FAIRNESS,
  SupportCategory.LECTURER_CONDUCT,
  SupportCategory.MARKING_DISPUTE,
  SupportCategory.ACADEMIC_PROCEDURE,
  SupportCategory.EXAM_ADMINISTRATION,
  SupportCategory.ACADEMIC_FEEDBACK,
]);

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  private assertCategoryMatchesDestination(
    destination: SupportDestination,
    category: SupportCategory,
  ): void {
    const valid =
      destination === SupportDestination.EXAMGUARD_PLATFORM_SUPPORT
        ? PLATFORM_CATEGORIES.has(category)
        : ACADEMIC_QUALITY_CATEGORIES.has(category);

    if (!valid) {
      throw new BadRequestException(
        'Selected support category does not belong to the chosen support destination.',
      );
    }
  }

  private async resolveUserSchoolScope(userId: string): Promise<string | null> {
    const latestReview = await this.prisma.accountReview.findFirst({
      where: { userId, schoolName: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { schoolName: true },
    });
    if (latestReview?.schoolName?.trim()) {
      return latestReview.schoolName.trim();
    }

    // Safely inspect optional profile relations if present in the Prisma client
    const dynamicPrisma = this.prisma as unknown as Record<string, any>;
    try {
      const codProfile = await dynamicPrisma.cODProfile?.findUnique?.({
        where: { userId },
        include: { school: true },
      });
      if (codProfile?.school?.name) return String(codProfile.school.name).trim();
    } catch {
      // Ignore if relation naming differs
    }

    try {
      const lecturerProfile = await dynamicPrisma.lecturerProfile?.findUnique?.({
        where: { userId },
        include: { school: true },
      });
      if (lecturerProfile?.school?.name) return String(lecturerProfile.school.name).trim();
    } catch {
      // Ignore if relation naming differs
    }

    try {
      const studentProfile = await dynamicPrisma.studentProfile?.findUnique?.({
        where: { userId },
        include: { programme: { include: { school: true } } },
      });
      if (studentProfile?.programme?.school?.name) {
        return String(studentProfile.programme.school.name).trim();
      }
    } catch {
      // Ignore if relation naming differs
    }

    return null;
  }

  private async generateUniqueReference(destination: SupportDestination): Promise<string> {
    const prefix =
      destination === SupportDestination.EXAMGUARD_PLATFORM_SUPPORT
        ? 'EG-SUP'
        : 'MUST-AQ';
    const now = new Date();
    const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

    for (let attempt = 0; attempt < 8; attempt++) {
      const suffix = String(randomInt(1000, 9999));
      const candidate = `${prefix}-${ym}-${suffix}`;
      const existing = await this.prisma.supportTicket.findUnique({
        where: { referenceNumber: candidate },
        select: { id: true },
      });
      if (!existing) return candidate;
    }
    return `${prefix}-${ym}-${Date.now().toString().slice(-6)}`;
  }

  async createTicket(user: AuthenticatedUser, dto: CreateSupportTicketDto) {
    this.assertCategoryMatchesDestination(dto.destination, dto.category);

    const schoolName = await this.resolveUserSchoolScope(user.id);
    const referenceNumber = await this.generateUniqueReference(dto.destination);
    const subject = dto.subject.trim();
    const description = dto.description.trim();
    const examReference = dto.examReference?.trim() || null;

    const ticket = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          referenceNumber,
          subject,
          description,
          category: dto.category,
          destination: dto.destination,
          status: SupportTicketStatus.OPEN,
          priority: dto.priority ?? SupportTicketPriority.NORMAL,
          examReference,
          requesterId: user.id,
          requesterRole: user.role,
          institutionId: user.institutionId ?? null,
          schoolName,
          messages: {
            create: {
              senderId: user.id,
              senderRole: user.role,
              isStaffNote: false,
              body: description,
            },
          },
        },
        include: {
          requester: {
            select: { id: true, fullName: true, email: true, role: true },
          },
          messages: {
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: { id: true },
          },
          _count: { select: { messages: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'SUPPORT_TICKET_CREATED',
          entityType: 'SupportTicket',
          entityId: created.id,
          metadata: {
            referenceNumber: created.referenceNumber,
            destination: created.destination,
            category: created.category,
          },
        },
      });

      // Notify authorized staff within the same institution
      if (user.institutionId) {
        const admins = await tx.user.findMany({
          where: {
            institutionId: user.institutionId,
            role: Role.ADMIN,
            id: { not: user.id },
          },
          select: { id: true },
          take: 15,
        });

        const recipientIds = new Set(admins.map((a) => a.id));

        if (dto.destination === SupportDestination.ACADEMIC_QUALITY_MUST) {
          const cods = await tx.user.findMany({
            where: {
              institutionId: user.institutionId,
              role: Role.COD,
              id: { not: user.id },
            },
            select: { id: true },
            take: 25,
          });
          for (const cod of cods) {
            if (!schoolName) {
              recipientIds.add(cod.id);
            } else {
              const codSchool = await this.resolveUserSchoolScope(cod.id);
              if (codSchool && codSchool === schoolName) {
                recipientIds.add(cod.id);
              }
            }
          }
        }

        if (recipientIds.size > 0) {
          const channelLabel =
            dto.destination === SupportDestination.EXAMGUARD_PLATFORM_SUPPORT
              ? 'Platform Support'
              : 'Academic Quality at MUST';
          const initialMessageId = created.messages?.[0]?.id ?? null;
          await tx.notification.createMany({
            data: Array.from(recipientIds).map((recipientId) => ({
              userId: recipientId,
              type: 'SUPPORT_TICKET_CREATED',
              entityType: 'SupportTicket',
              entityId: created.id,
              messageId: initialMessageId,
              metadata: {
                referenceNumber: created.referenceNumber,
                destination: created.destination,
                category: created.category,
                audience: 'STAFF',
              },
              title: `New ${channelLabel} request (${referenceNumber})`,
              message: `${subject} — submitted by ${created.requester.fullName} (${user.role}).`,
            })),
          });
        }
      }

      return created;
    });

    return ticket;
  }

  async listMyTickets(user: AuthenticatedUser) {
    return this.prisma.supportTicket.findMany({
      where: { requesterId: user.id },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            body: true,
            senderRole: true,
            isStaffNote: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async listInboxTickets(user: AuthenticatedUser, filters: ListInboxTicketsDto) {
    if (user.role !== Role.ADMIN && user.role !== Role.COD) {
      throw new ForbiddenException('You are not authorized to view the support inbox.');
    }

    const where: Prisma.SupportTicketWhereInput = {};

    if (user.role === Role.ADMIN) {
      if (user.institutionId) {
        where.institutionId = user.institutionId;
      }
      if (filters.destination) {
        where.destination = filters.destination;
      }
    } else if (user.role === Role.COD) {
      if (!user.institutionId) {
        return [];
      }
      const codSchool = await this.resolveUserSchoolScope(user.id);
      if (!codSchool) {
        // Safe fallback: when COD school scope cannot be verified, do not grant unrestricted access;
        // requests remain managed by the authorized ADMIN institutional queue.
        return [];
      }
      where.destination = SupportDestination.ACADEMIC_QUALITY_MUST;
      where.institutionId = user.institutionId;
      where.schoolName = codSchool;
    }

    if (filters.category) {
      where.category = filters.category;
    }
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.search?.trim()) {
      const term = filters.search.trim();
      where.OR = [
        { referenceNumber: { contains: term, mode: 'insensitive' } },
        { subject: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { examReference: { contains: term, mode: 'insensitive' } },
        { requester: { fullName: { contains: term, mode: 'insensitive' } } },
      ];
    }

    return this.prisma.supportTicket.findMany({
      where,
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      take: 150,
      include: {
        requester: {
          select: { id: true, fullName: true, email: true, role: true },
        },
        assignedTo: {
          select: { id: true, fullName: true, role: true },
        },
        _count: { select: { messages: true } },
      },
    });
  }

  private async assertCanAccessTicket(user: AuthenticatedUser, ticketId: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        requester: {
          select: { id: true, fullName: true, email: true, role: true },
        },
        assignedTo: {
          select: { id: true, fullName: true, role: true },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundException('Support ticket not found.');
    }

    if (ticket.requesterId === user.id) {
      return { ticket, isStaffHandler: false };
    }

    if (user.role === Role.ADMIN) {
      if (!ticket.institutionId || !user.institutionId || ticket.institutionId === user.institutionId) {
        return { ticket, isStaffHandler: true };
      }
      throw new NotFoundException('Support ticket not found.');
    }

    if (user.role === Role.COD) {
      if (
        ticket.destination !== SupportDestination.ACADEMIC_QUALITY_MUST ||
        !user.institutionId ||
        ticket.institutionId !== user.institutionId
      ) {
        throw new NotFoundException('Support ticket not found.');
      }
      const codSchool = await this.resolveUserSchoolScope(user.id);
      if (!codSchool || !ticket.schoolName || ticket.schoolName !== codSchool) {
        throw new NotFoundException('Support ticket not found.');
      }
      return { ticket, isStaffHandler: true };
    }

    throw new NotFoundException('Support ticket not found.');
  }

  async getTicket(user: AuthenticatedUser, ticketId: string) {
    const { ticket, isStaffHandler } = await this.assertCanAccessTicket(user, ticketId);
    const messages = await this.prisma.supportTicketMessage.findMany({
      where: { ticketId: ticket.id },
      orderBy: { createdAt: 'asc' },
      include: {
        sender: {
          select: { id: true, fullName: true, role: true },
        },
      },
    });

    return {
      ...ticket,
      canManage: isStaffHandler,
      messages,
    };
  }

  async listMessages(user: AuthenticatedUser, ticketId: string) {
    const { ticket } = await this.assertCanAccessTicket(user, ticketId);
    return this.prisma.supportTicketMessage.findMany({
      where: { ticketId: ticket.id },
      orderBy: { createdAt: 'asc' },
      include: {
        sender: {
          select: { id: true, fullName: true, role: true },
        },
      },
    });
  }

  async addMessage(user: AuthenticatedUser, ticketId: string, dto: CreateTicketMessageDto) {
    const { ticket, isStaffHandler } = await this.assertCanAccessTicket(user, ticketId);

    if (ticket.status === SupportTicketStatus.CLOSED && !isStaffHandler) {
      throw new BadRequestException(
        'This support ticket is closed. Please open a new request if you still need assistance.',
      );
    }

    const cleanBody = dto.body.trim();
    if (!cleanBody) {
      throw new BadRequestException('Message content cannot be empty.');
    }

    const message = await this.prisma.$transaction(async (tx) => {
      const createdMessage = await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          senderId: user.id,
          senderRole: user.role,
          isStaffNote: isStaffHandler,
          body: cleanBody,
        },
        include: {
          sender: {
            select: { id: true, fullName: true, role: true },
          },
        },
      });

      const nextStatus =
        isStaffHandler && ticket.status === SupportTicketStatus.OPEN
          ? SupportTicketStatus.IN_PROGRESS
          : ticket.status;

      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: {
          status: nextStatus,
          assignedToId: isStaffHandler && !ticket.assignedToId ? user.id : ticket.assignedToId,
        },
      });

      if (isStaffHandler && ticket.requesterId !== user.id) {
        await tx.notification.create({
          data: {
            userId: ticket.requesterId,
            type: 'SUPPORT_REPLY',
            entityType: 'SupportTicket',
            entityId: ticket.id,
            messageId: createdMessage.id,
            metadata: {
              referenceNumber: ticket.referenceNumber,
              destination: ticket.destination,
              senderRole: user.role,
              audience: 'REQUESTER',
            },
            title: `Support reply on ${ticket.referenceNumber}`,
            message: `${user.fullName} replied to "${ticket.subject}".`,
          },
        });
      } else if (!isStaffHandler && ticket.assignedToId && ticket.assignedToId !== user.id) {
        await tx.notification.create({
          data: {
            userId: ticket.assignedToId,
            type: 'SUPPORT_REPLY',
            entityType: 'SupportTicket',
            entityId: ticket.id,
            messageId: createdMessage.id,
            metadata: {
              referenceNumber: ticket.referenceNumber,
              destination: ticket.destination,
              senderRole: user.role,
              audience: 'STAFF',
            },
            title: `New requester reply on ${ticket.referenceNumber}`,
            message: `${user.fullName} added a reply to "${ticket.subject}".`,
          },
        });
      }

      return createdMessage;
    });

    return message;
  }

  async updateStatus(user: AuthenticatedUser, ticketId: string, dto: UpdateTicketStatusDto) {
    const { ticket, isStaffHandler } = await this.assertCanAccessTicket(user, ticketId);

    if (!isStaffHandler) {
      throw new ForbiddenException('Only authorized support handlers can update ticket status.');
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.supportTicket.update({
        where: { id: ticket.id },
        data: {
          status: dto.status,
          priority: dto.priority ?? ticket.priority,
          assignedToId: ticket.assignedToId ?? user.id,
          resolvedAt:
            dto.status === SupportTicketStatus.RESOLVED
              ? ticket.resolvedAt ?? now
              : dto.status === SupportTicketStatus.OPEN || dto.status === SupportTicketStatus.IN_PROGRESS
                ? null
                : ticket.resolvedAt,
          closedAt:
            dto.status === SupportTicketStatus.CLOSED
              ? ticket.closedAt ?? now
              : null,
        },
        include: {
          requester: {
            select: { id: true, fullName: true, email: true, role: true },
          },
          assignedTo: {
            select: { id: true, fullName: true, role: true },
          },
          _count: { select: { messages: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'SUPPORT_TICKET_STATUS_UPDATED',
          entityType: 'SupportTicket',
          entityId: ticket.id,
          metadata: {
            referenceNumber: ticket.referenceNumber,
            previousStatus: ticket.status,
            newStatus: dto.status,
          },
        },
      });

      if (ticket.requesterId !== user.id && ticket.status !== dto.status) {
        const readableStatus = dto.status.replace('_', ' ');
        await tx.notification.create({
          data: {
            userId: ticket.requesterId,
            type: 'SUPPORT_STATUS_UPDATED',
            entityType: 'SupportTicket',
            entityId: ticket.id,
            metadata: {
              referenceNumber: ticket.referenceNumber,
              destination: ticket.destination,
              status: dto.status,
              audience: 'REQUESTER',
            },
            title: `Ticket ${ticket.referenceNumber} marked ${readableStatus}`,
            message: `Your support request "${ticket.subject}" is now ${readableStatus}.`,
          },
        });
      }

      return next;
    });

    return updated;
  }
}
