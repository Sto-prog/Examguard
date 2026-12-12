#!/usr/bin/env python3
"""
ExamGuard Help & Support Center — Complete, Non-Destructive Installer & Verifier
Run from: ~/ProjectTrial
Command:  python3 install_help_support.py
"""
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path.cwd()
BACKEND = ROOT / "backend"
SCHEMA_PATH = BACKEND / "prisma" / "schema.prisma"
APP_MODULE_PATH = BACKEND / "src" / "app.module.ts"
APP_TSX_PATH = ROOT / "src" / "App.tsx"
MAIN_TSX_PATH = ROOT / "src" / "main.tsx"
APP_SHELL_PATH = ROOT / "src" / "components" / "shared" / "AppShell.tsx"


def assert_project_root() -> None:
    required = [SCHEMA_PATH, APP_MODULE_PATH, APP_TSX_PATH, MAIN_TSX_PATH, APP_SHELL_PATH]
    missing = [str(p.relative_to(ROOT)) for p in required if not p.exists()]
    if missing:
        print(f"[ERROR] Run this script from ~/ProjectTrial. Missing expected files: {missing}")
        sys.exit(1)


def run_cmd(cmd: list[str], cwd: Path, label: str, allow_fail: bool = False) -> int:
    print(f"\n>>> [{label}] ({cwd.relative_to(ROOT) if cwd != ROOT else '.'}): {' '.join(cmd)}")
    proc = subprocess.run(cmd, cwd=str(cwd))
    if proc.returncode != 0 and not allow_fail:
        print(f"[ERROR] Step '{label}' failed with exit code {proc.returncode}.")
        sys.exit(proc.returncode)
    return proc.returncode


def write_file(rel_path: str, content: str) -> None:
    target = ROOT / rel_path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content.lstrip("\n"), encoding="utf-8")
    print(f"  [WRITE] {rel_path}")


def patch_prisma_schema() -> None:
    schema = SCHEMA_PATH.read_text(encoding="utf-8")
    if "model SupportTicket" in schema:
        print("  [SKIP] backend/prisma/schema.prisma already defines SupportTicket")
        return

    user_block_match = re.search(r"model\s+User\s*\{([\s\S]*?)\n\}", schema)
    if not user_block_match:
        print("[ERROR] Could not locate `model User` in backend/prisma/schema.prisma")
        sys.exit(1)

    user_block = user_block_match.group(1)
    rel_lines = []
    if "submittedSupportTickets" not in user_block:
        rel_lines.append('  submittedSupportTickets SupportTicket[]        @relation("SupportTicketRequester")')
    if "assignedSupportTickets" not in user_block:
        rel_lines.append('  assignedSupportTickets  SupportTicket[]        @relation("SupportTicketAssignee")')
    if "supportTicketMessages" not in user_block:
        rel_lines.append('  supportTicketMessages   SupportTicketMessage[] @relation("SupportTicketMessageSender")')

    if rel_lines:
        new_user_block = user_block + "\n" + "\n".join(rel_lines)
        schema = schema[:user_block_match.start(1)] + new_user_block + schema[user_block_match.end(1):]

    addition = """

enum SupportDestination {
  EXAMGUARD_PLATFORM_SUPPORT
  ACADEMIC_QUALITY_MUST
}

enum SupportCategory {
  LOGIN_ACCOUNT_ACCESS
  CAMERA_MICROPHONE
  EXAM_INTERRUPTION
  SUBMISSION_FAILURE
  PLATFORM_BUG
  TECHNICAL_ASSISTANCE
  EXAM_FAIRNESS
  LECTURER_CONDUCT
  MARKING_DISPUTE
  ACADEMIC_PROCEDURE
  EXAM_ADMINISTRATION
  ACADEMIC_FEEDBACK
}

enum SupportTicketStatus {
  OPEN
  IN_PROGRESS
  RESOLVED
  CLOSED
}

enum SupportTicketPriority {
  LOW
  NORMAL
  HIGH
  URGENT
}

model SupportTicket {
  id              String                 @id @default(uuid()) @db.Uuid
  referenceNumber String                 @unique
  subject         String
  description     String
  category        SupportCategory
  destination     SupportDestination
  status          SupportTicketStatus    @default(OPEN)
  priority        SupportTicketPriority  @default(NORMAL)
  examReference   String?
  requesterId     String                 @db.Uuid
  requesterRole   Role
  institutionId   String?                @db.Uuid
  schoolName      String?
  assignedToId    String?                @db.Uuid
  resolvedAt      DateTime?
  closedAt        DateTime?
  createdAt       DateTime               @default(now())
  updatedAt       DateTime               @updatedAt

  requester       User                   @relation("SupportTicketRequester", fields: [requesterId], references: [id], onDelete: Cascade)
  assignedTo      User?                  @relation("SupportTicketAssignee", fields: [assignedToId], references: [id], onDelete: SetNull)
  messages        SupportTicketMessage[]

  @@index([requesterId, createdAt])
  @@index([destination, status, createdAt])
  @@index([institutionId, destination, status])
  @@index([schoolName, destination, status])
}

model SupportTicketMessage {
  id          String        @id @default(uuid()) @db.Uuid
  ticketId    String        @db.Uuid
  senderId    String        @db.Uuid
  senderRole  Role
  isStaffNote Boolean       @default(false)
  body        String
  createdAt   DateTime      @default(now())

  ticket      SupportTicket @relation(fields: [ticketId], references: [id], onDelete: Cascade)
  sender      User          @relation("SupportTicketMessageSender", fields: [senderId], references: [id], onDelete: Cascade)

  @@index([ticketId, createdAt])
}
"""
    schema = schema.rstrip() + "\n" + addition
    SCHEMA_PATH.write_text(schema, encoding="utf-8")
    print("  [PATCH] backend/prisma/schema.prisma")


def patch_app_module() -> None:
    src = APP_MODULE_PATH.read_text(encoding="utf-8")
    if "SupportModule" in src:
        print("  [SKIP] backend/src/app.module.ts already imports SupportModule")
        return
    src = src.replace(
        "import { CODModule } from './cod/cod.module';",
        "import { CODModule } from './cod/cod.module';\nimport { SupportModule } from './support/support.module';",
    )
    src = src.replace(
        "    CODModule,\n  ],",
        "    CODModule,\n    SupportModule,\n  ],",
    )
    APP_MODULE_PATH.write_text(src, encoding="utf-8")
    print("  [PATCH] backend/src/app.module.ts")


def patch_main_tsx() -> None:
    src = MAIN_TSX_PATH.read_text(encoding="utf-8")
    if "help-support.css" in src:
        print("  [SKIP] src/main.tsx already imports help-support.css")
        return
    src = src.replace(
        "import './styles/theme-overrides.css';",
        "import './styles/theme-overrides.css';\nimport './styles/help-support.css';",
    )
    MAIN_TSX_PATH.write_text(src, encoding="utf-8")
    print("  [PATCH] src/main.tsx")


def patch_app_tsx() -> None:
    src = APP_TSX_PATH.read_text(encoding="utf-8")
    if "HelpCenter" in src:
        print("  [SKIP] src/App.tsx already declares Help & Support routes")
        return

    imports = """import HelpCenter from './pages/help/HelpCenter';
import HelpArticlePage from './pages/help/HelpArticlePage';
import SupportTicketsPage from './pages/help/SupportTicketsPage';
import SupportTicketDetailPage from './pages/help/SupportTicketDetailPage';
import AdminSupportInbox from './pages/admin/SupportInbox';
import CodAcademicQualityInbox from './pages/cod/AcademicQualityInbox';"""

    src = src.replace(
        "import ResendVerification from './pages/ResendVerification';",
        "import ResendVerification from './pages/ResendVerification';\n" + imports,
    )

    src = src.replace(
        """    <Route element={<ProtectedRoute roles={['STUDENT', 'LECTURER', 'COD', 'ADMIN']} />}><Route path="/account/profile" element={<ProfileSettings />} /></Route>""",
        """    <Route element={<ProtectedRoute roles={['STUDENT', 'LECTURER', 'COD', 'ADMIN']} />}>
      <Route path="/account/profile" element={<ProfileSettings />} />
      <Route path="/help" element={<HelpCenter />} />
      <Route path="/help/articles/:slug" element={<HelpArticlePage />} />
      <Route path="/help/tickets" element={<SupportTicketsPage />} />
      <Route path="/help/tickets/:ticketId" element={<SupportTicketDetailPage />} />
    </Route>""",
    )

    src = src.replace(
        """      <Route path="/cod/people" element={<CODPeople />} />
    </Route>""",
        """      <Route path="/cod/people" element={<CODPeople />} />
      <Route path="/cod/academic-quality" element={<CodAcademicQualityInbox />} />
    </Route>""",
    )

    src = src.replace(
        """      <Route path="/admin/academics" element={<AdminAcademics />} />
    </Route>""",
        """      <Route path="/admin/academics" element={<AdminAcademics />} />
      <Route path="/admin/support" element={<AdminSupportInbox />} />
    </Route>""",
    )

    APP_TSX_PATH.write_text(src, encoding="utf-8")
    print("  [PATCH] src/App.tsx")


def patch_app_shell() -> None:
    src = APP_SHELL_PATH.read_text(encoding="utf-8")
    if "/help" in src and "LifeBuoy" in src:
        print("  [SKIP] src/components/shared/AppShell.tsx already has Help & Support links")
        return

    src = src.replace(
        "  LayoutDashboard,",
        "  Inbox,\n  LayoutDashboard,\n  LifeBuoy,",
    )

    src = src.replace(
        """              <NavLink
                to="/cod/people"
                className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
              >
                <Users size={18} />
                Lecturers &amp; reps
              </NavLink>""",
        """              <NavLink
                to="/cod/people"
                className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
              >
                <Users size={18} />
                Lecturers &amp; reps
              </NavLink>

              <NavLink
                to="/cod/academic-quality"
                className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
              >
                <Inbox size={18} />
                Academic quality
              </NavLink>""",
    )

    src = src.replace(
        """    { to: '/admin/academics', label: 'Academics', icon: School },
  ];""",
        """    { to: '/admin/academics', label: 'Academics', icon: School },
    { to: '/admin/support', label: 'Support inbox', icon: Inbox },
  ];""",
    )

    src = src.replace(
        """          <span className="side-nav-label side-nav-label-account">ACCOUNT</span>
          <NavLink
            to="/account/profile"
            className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
          >
            <Settings size={18} />
            Profile settings
          </NavLink>""",
        """          <span className="side-nav-label side-nav-label-account">ACCOUNT</span>
          <NavLink
            to="/help"
            className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
          >
            <LifeBuoy size={18} />
            Help &amp; support
          </NavLink>
          <NavLink
            to="/account/profile"
            className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
          >
            <Settings size={18} />
            Profile settings
          </NavLink>""",
    )

    APP_SHELL_PATH.write_text(src, encoding="utf-8")
    print("  [PATCH] src/components/shared/AppShell.tsx")


# ---------------------------------------------------------------------------
# BACKEND FILES
# ---------------------------------------------------------------------------

BACKEND_FILES: dict[str, str] = {
    "backend/src/support/dto/create-support-ticket.dto.ts": """
import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  SupportCategory,
  SupportDestination,
  SupportTicketPriority,
} from '@prisma/client';

export class CreateSupportTicketDto {
  @IsEnum(SupportDestination)
  destination!: SupportDestination;

  @IsEnum(SupportCategory)
  category!: SupportCategory;

  @IsString()
  @MinLength(5)
  @MaxLength(160)
  subject!: string;

  @IsString()
  @MinLength(15)
  @MaxLength(5000)
  description!: string;

  @IsOptional()
  @IsEnum(SupportTicketPriority)
  priority?: SupportTicketPriority;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  examReference?: string;
}
""",
    "backend/src/support/dto/create-ticket-message.dto.ts": """
import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateTicketMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;
}
""",
    "backend/src/support/dto/update-ticket-status.dto.ts": """
import { IsEnum, IsOptional } from 'class-validator';
import { SupportTicketPriority, SupportTicketStatus } from '@prisma/client';

export class UpdateTicketStatusDto {
  @IsEnum(SupportTicketStatus)
  status!: SupportTicketStatus;

  @IsOptional()
  @IsEnum(SupportTicketPriority)
  priority?: SupportTicketPriority;
}
""",
    "backend/src/support/dto/list-inbox-tickets.dto.ts": """
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  SupportCategory,
  SupportDestination,
  SupportTicketStatus,
} from '@prisma/client';

export class ListInboxTicketsDto {
  @IsOptional()
  @IsEnum(SupportDestination)
  destination?: SupportDestination;

  @IsOptional()
  @IsEnum(SupportCategory)
  category?: SupportCategory;

  @IsOptional()
  @IsEnum(SupportTicketStatus)
  status?: SupportTicketStatus;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}
""",
    "backend/src/support/support.service.ts": """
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
          await tx.notification.createMany({
            data: Array.from(recipientIds).map((recipientId) => ({
              userId: recipientId,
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
            title: `Support reply on ${ticket.referenceNumber}`,
            message: `${user.fullName} replied to "${ticket.subject}".`,
          },
        });
      } else if (!isStaffHandler && ticket.assignedToId && ticket.assignedToId !== user.id) {
        await tx.notification.create({
          data: {
            userId: ticket.assignedToId,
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
""",
    "backend/src/support/support.controller.ts": """
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateSupportTicketDto } from './dto/create-support-ticket.dto';
import { CreateTicketMessageDto } from './dto/create-ticket-message.dto';
import { ListInboxTicketsDto } from './dto/list-inbox-tickets.dto';
import { UpdateTicketStatusDto } from './dto/update-ticket-status.dto';
import { SupportService } from './support.service';

@Controller('support')
@UseGuards(AuthGuard('jwt'))
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Post('tickets')
  createTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSupportTicketDto,
  ) {
    return this.support.createTicket(user, dto);
  }

  @Get('tickets/my')
  listMyTickets(@CurrentUser() user: AuthenticatedUser) {
    return this.support.listMyTickets(user);
  }

  @Get('tickets/inbox')
  listInboxTickets(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListInboxTicketsDto,
  ) {
    return this.support.listInboxTickets(user, query);
  }

  @Get('tickets/:id')
  getTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.support.getTicket(user, id);
  }

  @Get('tickets/:id/messages')
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.support.listMessages(user, id);
  }

  @Post('tickets/:id/messages')
  addMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTicketMessageDto,
  ) {
    return this.support.addMessage(user, id, dto);
  }

  @Patch('tickets/:id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTicketStatusDto,
  ) {
    return this.support.updateStatus(user, id, dto);
  }
}
""",
    "backend/src/support/support.module.ts": """
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SupportController } from './support.controller';
import { SupportService } from './support.service';

@Module({
  imports: [PrismaModule],
  controllers: [SupportController],
  providers: [SupportService],
  exports: [SupportService],
})
export class SupportModule {}
""",
}


# ---------------------------------------------------------------------------
# FRONTEND FILES
# ---------------------------------------------------------------------------

FRONTEND_FILES: dict[str, str] = {
    "src/types/support.ts": """
export type UserRole = 'STUDENT' | 'LECTURER' | 'COD' | 'ADMIN';

export type SupportDestination =
  | 'EXAMGUARD_PLATFORM_SUPPORT'
  | 'ACADEMIC_QUALITY_MUST';

export type SupportCategory =
  | 'LOGIN_ACCOUNT_ACCESS'
  | 'CAMERA_MICROPHONE'
  | 'EXAM_INTERRUPTION'
  | 'SUBMISSION_FAILURE'
  | 'PLATFORM_BUG'
  | 'TECHNICAL_ASSISTANCE'
  | 'EXAM_FAIRNESS'
  | 'LECTURER_CONDUCT'
  | 'MARKING_DISPUTE'
  | 'ACADEMIC_PROCEDURE'
  | 'EXAM_ADMINISTRATION'
  | 'ACADEMIC_FEEDBACK';

export type SupportTicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export type SupportTicketPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export interface SupportTicketMessage {
  id: string;
  ticketId: string;
  senderId: string;
  senderRole: UserRole;
  isStaffNote: boolean;
  body: string;
  createdAt: string;
  sender?: {
    id: string;
    fullName: string;
    role: UserRole;
  };
}

export interface SupportTicket {
  id: string;
  referenceNumber: string;
  subject: string;
  description: string;
  category: SupportCategory;
  destination: SupportDestination;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  examReference: string | null;
  requesterId: string;
  requesterRole: UserRole;
  institutionId: string | null;
  schoolName: string | null;
  assignedToId: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  canManage?: boolean;
  requester?: {
    id: string;
    fullName: string;
    email: string;
    role: UserRole;
  };
  assignedTo?: {
    id: string;
    fullName: string;
    role: UserRole;
  } | null;
  messages?: SupportTicketMessage[];
  _count?: {
    messages: number;
  };
}

export type HelpCategoryId =
  | 'getting-started'
  | 'student-guide'
  | 'lecturer-guide'
  | 'cod-guide'
  | 'admin-guide'
  | 'technical-support'
  | 'security-privacy'
  | 'faqs';

export interface HelpCategoryMeta {
  id: HelpCategoryId;
  title: string;
  description: string;
  roles: UserRole[];
  iconName: string;
}

export interface HelpArticleSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface HelpArticle {
  slug: string;
  title: string;
  description: string;
  category: Exclude<HelpCategoryId, 'faqs'>;
  roles: UserRole[];
  keywords: string[];
  featured?: boolean;
  recentlyUpdated?: boolean;
  lastUpdated: string;
  steps?: string[];
  sections: HelpArticleSection[];
  warnings?: string[];
  relatedSlugs: string[];
  defaultSupportDestination?: SupportDestination;
  defaultSupportCategory?: SupportCategory;
}

export interface HelpFaq {
  id: string;
  question: string;
  answer: string;
  category: HelpCategoryId;
  roles: UserRole[];
  keywords: string[];
  relatedArticleSlugs: string[];
  supportDestination?: SupportDestination;
  supportCategory?: SupportCategory;
}
""",
    "src/services/support.ts": """
import { api } from './api';
import type {
  SupportCategory,
  SupportDestination,
  SupportTicket,
  SupportTicketMessage,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../types/support';

export interface CreateSupportTicketPayload {
  destination: SupportDestination;
  category: SupportCategory;
  subject: string;
  description: string;
  priority?: SupportTicketPriority;
  examReference?: string;
}

export interface InboxFilters {
  destination?: SupportDestination | '';
  category?: SupportCategory | '';
  status?: SupportTicketStatus | '';
  search?: string;
}

export const SUPPORT_DESTINATION_META: Record<
  SupportDestination,
  {
    label: string;
    shortLabel: string;
    tagline: string;
    description: string;
  }
> = {
  EXAMGUARD_PLATFORM_SUPPORT: {
    label: 'ExamGuard Platform Support',
    shortLabel: 'Platform Support',
    tagline: 'Technical & System Assistance',
    description:
      'For login issues, camera/microphone setup, examination interruptions, submission errors, platform bugs, and technical troubleshooting.',
  },
  ACADEMIC_QUALITY_MUST: {
    label: 'Academic Quality at MUST',
    shortLabel: 'Academic Quality',
    tagline: 'Academic Governance & Quality Assurance',
    description:
      'For examination fairness concerns, lecturer conduct reports, marking disputes, academic procedure complaints, and institutional feedback.',
  },
};

export const SUPPORT_CATEGORIES_BY_DESTINATION: Record<
  SupportDestination,
  Array<{ value: SupportCategory; label: string }>
> = {
  EXAMGUARD_PLATFORM_SUPPORT: [
    { value: 'LOGIN_ACCOUNT_ACCESS', label: 'Login & Account Access' },
    { value: 'CAMERA_MICROPHONE', label: 'Camera & Microphone Problems' },
    { value: 'EXAM_INTERRUPTION', label: 'Examination Interruption / Frozen Page' },
    { value: 'SUBMISSION_FAILURE', label: 'Answer Saving or Submission Failure' },
    { value: 'PLATFORM_BUG', label: 'Platform Bug or Display Issue' },
    { value: 'TECHNICAL_ASSISTANCE', label: 'General Technical Assistance' },
  ],
  ACADEMIC_QUALITY_MUST: [
    { value: 'MARKING_DISPUTE', label: 'Marking Dispute / Remark Review' },
    { value: 'EXAM_FAIRNESS', label: 'Examination Fairness Concern' },
    { value: 'LECTURER_CONDUCT', label: 'Lecturer Conduct Concern' },
    { value: 'ACADEMIC_PROCEDURE', label: 'Academic Procedure Complaint' },
    { value: 'EXAM_ADMINISTRATION', label: 'Examination Administration Concern' },
    { value: 'ACADEMIC_FEEDBACK', label: 'Institutional Academic Feedback' },
  ],
};

export const SUPPORT_CATEGORY_LABELS: Record<SupportCategory, string> = {
  LOGIN_ACCOUNT_ACCESS: 'Login & Account Access',
  CAMERA_MICROPHONE: 'Camera & Microphone Problems',
  EXAM_INTERRUPTION: 'Examination Interruption',
  SUBMISSION_FAILURE: 'Submission Failure',
  PLATFORM_BUG: 'Platform Bug',
  TECHNICAL_ASSISTANCE: 'General Technical Assistance',
  EXAM_FAIRNESS: 'Examination Fairness Concern',
  LECTURER_CONDUCT: 'Lecturer Conduct Concern',
  MARKING_DISPUTE: 'Marking Dispute',
  ACADEMIC_PROCEDURE: 'Academic Procedure Complaint',
  EXAM_ADMINISTRATION: 'Examination Administration Concern',
  ACADEMIC_FEEDBACK: 'Institutional Academic Feedback',
};

export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export const supportService = {
  createTicket: (payload: CreateSupportTicketPayload) =>
    api<SupportTicket>('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listMyTickets: () => api<SupportTicket[]>('/support/tickets/my'),

  listInboxTickets: (filters: InboxFilters = {}) => {
    const params = new URLSearchParams();
    if (filters.destination) params.set('destination', filters.destination);
    if (filters.category) params.set('category', filters.category);
    if (filters.status) params.set('status', filters.status);
    if (filters.search?.trim()) params.set('search', filters.search.trim());
    const qs = params.toString();
    return api<SupportTicket[]>(`/support/tickets/inbox${qs ? `?${qs}` : ''}`);
  },

  getTicket: (id: string) => api<SupportTicket>(`/support/tickets/${id}`),

  listMessages: (id: string) =>
    api<SupportTicketMessage[]>(`/support/tickets/${id}/messages`),

  addMessage: (id: string, body: string) =>
    api<SupportTicketMessage>(`/support/tickets/${id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  updateStatus: (
    id: string,
    payload: { status: SupportTicketStatus; priority?: SupportTicketPriority },
  ) =>
    api<SupportTicket>(`/support/tickets/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};
""",
    "src/data/helpContent.ts": """
import type { HelpArticle, HelpCategoryMeta, HelpFaq } from '../types/support';

export const HELP_CATEGORIES: HelpCategoryMeta[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    description: 'Account registration, email verification, institutional approval, and workspace navigation.',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    iconName: 'Compass',
  },
  {
    id: 'student-guide',
    title: 'Student Guide',
    description: 'Unit enrollment view, exam schedules, live proctoring setup, timers, submissions, and reviewing results.',
    roles: ['STUDENT'],
    iconName: 'GraduationCap',
  },
  {
    id: 'lecturer-guide',
    title: 'Lecturer Guide',
    description: 'Question banks, creating & publishing exams, live invigilation monitoring, marking, and releasing results.',
    roles: ['LECTURER'],
    iconName: 'BookOpen',
  },
  {
    id: 'cod-guide',
    title: 'COD Guide',
    description: 'Departmental oversight, allocating units to lecturers by year/semester, and monitoring exam readiness.',
    roles: ['COD'],
    iconName: 'Briefcase',
  },
  {
    id: 'admin-guide',
    title: 'Administrator Guide',
    description: 'User approvals, academic hierarchy management, role permissions, and reviewing support queues.',
    roles: ['ADMIN'],
    iconName: 'Shield',
  },
  {
    id: 'technical-support',
    title: 'Technical Support',
    description: 'Step-by-step fixes for login issues, camera/microphone permissions, frozen pages, and network drops.',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    iconName: 'Wrench',
  },
  {
    id: 'security-privacy',
    title: 'Security & Privacy',
    description: 'How ExamGuard protects exam payloads, handles webcam/audio streams, and logs integrity events.',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    iconName: 'Lock',
  },
  {
    id: 'faqs',
    title: 'Frequently Asked Questions',
    description: 'Quick answers to the most common student, lecturer, COD, and administrator questions.',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    iconName: 'HelpCircle',
  },
];

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: 'getting-started-account-approval',
    title: 'Account Registration, Email Verification & Institutional Approval',
    description: 'How to register for your role, verify your email address, and complete institutional account activation.',
    category: 'getting-started',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    keywords: ['register', 'login', 'verify email', 'resend verification', 'pending approval', 'account status'],
    featured: true,
    lastUpdated: '2026-12-05',
    steps: [
      'Open the registration route matching your role (/student/register, /lecturer/register, or /cod/register) and enter your institutional details.',
      'Check your email inbox for the verification link and complete verification at /verify-email (or request a fresh link via /resend-verification).',
      'Wait for institutional review where required—Administrators review academic details such as school, programme, and year of study before activating full workspace access.',
      'Sign in through your role-specific login portal and review your profile details under Account → Profile settings.',
    ],
    sections: [
      {
        heading: 'Role-Specific Login Portals',
        paragraphs: [
          'ExamGuard separates authentication entry points by role (/student/login, /lecturer/login, /cod/login, and /admin/login). After authentication, ExamGuard issues a JWT session and routes you automatically to your authorized workspace.',
        ],
      },
      {
        heading: 'Updating Profile Details & Password',
        paragraphs: [
          'Once signed in, open Profile settings from the left sidebar under Account to inspect your institutional assignment, update your profile photo, or manage account preferences.',
        ],
      },
    ],
    warnings: [
      'If your account is still awaiting institutional approval or email verification, examination access remains restricted until activation completes.',
    ],
    relatedSlugs: ['troubleshooting-login-access', 'student-dashboard-schedules', 'security-account-protection'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'LOGIN_ACCOUNT_ACCESS',
  },
  {
    slug: 'student-dashboard-schedules',
    title: 'Student Dashboard, Enrolled Units & Examination Schedules',
    description: 'Navigate your student overview, check registered units for the active semester, and track scheduled exam windows.',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['student dashboard', 'my units', 'my examinations', 'schedule', 'timetable', 'upcoming exams'],
    featured: true,
    lastUpdated: '2026-12-06',
    steps: [
      'Open Overview (/student/dashboard) after signing in to see active academic term details, upcoming examinations, and recent notifications.',
      'Select My units (/student/units) to verify the units linked to your programme, academic year, and current semester.',
      'Select My examinations (/student/exams) to view published examinations, scheduled start and end windows, duration, and current attempt status.',
    ],
    sections: [
      {
        heading: 'Understanding Examination Availability Windows',
        paragraphs: [
          'An examination only opens for entry when its status is published and the current server time falls within the configured examination window. Check both the start time and entry deadline before the session begins.',
        ],
      },
    ],
    warnings: [
      'If a unit you are registered for does not appear under My units, verify your programme and year/semester details in Profile settings or contact your Coordinator of Department.',
    ],
    relatedSlugs: ['student-accessing-taking-exams', 'troubleshooting-missing-results', 'getting-started-account-approval'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    slug: 'student-accessing-taking-exams',
    title: 'Accessing Examinations, Instructions, Question Navigation & Timers',
    description: 'Complete walkthrough of entering an active exam, reading instructions, navigating questions, and tracking the countdown timer.',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['access exam', 'take exam', 'instructions', 'timer', 'navigate questions', 'countdown', 'save answer'],
    featured: true,
    recentlyUpdated: true,
    lastUpdated: '2026-12-09',
    steps: [
      'Navigate to My examinations (/student/exams) at least 10 minutes before your scheduled start time.',
      'Click Enter Examination on an active paper to open the examination room (/student/exams/:examId/take).',
      'Read all examination instructions carefully, including total marks, allowed duration, and proctoring requirements, before starting your attempt.',
      'Grant browser camera and microphone permissions when prompted so your LiveKit/WebRTC proctoring session initializes cleanly.',
      'Move between questions using the question navigation panel or Previous/Next controls; answers save per question with cryptographic request signing.',
      'Monitor the live countdown timer displayed in the exam header—when time expires, your saved responses are finalized automatically.',
    ],
    sections: [
      {
        heading: 'How Answer Persistence Works',
        paragraphs: [
          'Each response is persisted against your unique attempt and question pair as you work. Every save and submission request carries a monotonic sequence number and HMAC-SHA256 signature tied to your active attempt.',
        ],
      },
    ],
    warnings: [
      'Do not open the same examination attempt across multiple browser tabs or devices simultaneously; out-of-order request sequences are rejected by ExamGuard replay protection.',
    ],
    relatedSlugs: ['student-camera-mic-proctoring', 'student-network-interruptions-submission', 'security-exam-cryptography'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'EXAM_INTERRUPTION',
  },
  {
    slug: 'student-camera-mic-proctoring',
    title: 'Camera, Microphone Permissions & AI-Assisted Proctoring',
    description: 'How webcam and audio checks work during an examination and what AI-assisted proctoring monitors.',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['camera', 'microphone', 'webcam', 'proctoring', 'ai proctoring', 'multiple faces', 'permissions'],
    featured: true,
    lastUpdated: '2026-12-08',
    steps: [
      'Use a modern Chromium-based browser (Chrome or Edge) or Firefox on a device with a working webcam and microphone.',
      'When your browser prompts for camera and microphone access, select Allow for the ExamGuard origin.',
      'Position yourself in a well-lit, quiet room with your face clearly centered in the camera frame and no other individuals visible behind you.',
      'Keep the examination tab in the foreground throughout the session and avoid external devices or screen-capture shortcuts.',
    ],
    sections: [
      {
        heading: 'What AI-Assisted Proctoring Records',
        paragraphs: [
          'During an active attempt, ExamGuard streams live video/audio via LiveKit/WebRTC for authorized invigilator observation and runs browser-side checks for anomalies such as multiple faces, no face detected, gaze diversion, phone detection, screen-capture shortcuts, tab switches, or sustained background audio.',
          'Detected anomalies are recorded as ProctoringEvent entries with severity levels for human invigilator review. Automated flags do not unilaterally grade your paper; assigned lecturers and invigilators review flagged events alongside session context.',
        ],
      },
    ],
    warnings: [
      'Blocking camera or microphone permissions prevents the proctored exam session from initializing properly.',
    ],
    relatedSlugs: ['troubleshooting-camera-microphone', 'security-camera-privacy', 'student-accessing-taking-exams'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'CAMERA_MICROPHONE',
  },
  {
    slug: 'student-network-interruptions-submission',
    title: 'Internet Disconnections, Exam Interruptions & Final Answer Submission',
    description: 'What to do if your Wi-Fi drops, your browser freezes, or you need to verify final submission of your exam.',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['internet disconnect', 'wifi drop', 'frozen page', 'submit exam', 'submission failure', 'interruption'],
    featured: true,
    recentlyUpdated: true,
    lastUpdated: '2026-12-10',
    steps: [
      'If your internet connection drops briefly, stay calm and avoid repeatedly clicking Submit or opening duplicate tabs.',
      'Once connectivity returns, refresh the active examination page if needed; previously saved responses remain stored on the server.',
      'Before your countdown timer reaches zero, review the question navigator to confirm every intended question shows a saved response.',
      'Click Submit Examination and confirm in the submission prompt, then wait for confirmation that your attempt status has transitioned to submitted.',
    ],
    sections: [
      {
        heading: 'Handling Prolonged Interruptions',
        paragraphs: [
          'If a power outage or prolonged network failure prevents you from completing within the active window, submit an ExamGuard Platform Support ticket immediately with your unit code, exam title, and approximate time of interruption so invigilators and administrators can inspect your attempt logs.',
        ],
      },
    ],
    warnings: [
      'Never clear browser cookies or local storage during an active examination, as your active JWT session and attempt signing keys reside in browser memory/session state.',
    ],
    relatedSlugs: ['troubleshooting-network-frozen-submission', 'student-accessing-taking-exams', 'student-results-review-remarks'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'SUBMISSION_FAILURE',
  },
  {
    slug: 'student-results-review-remarks',
    title: 'Accessing Results, Reviewing Submitted Papers, Remarks & Marking Concerns',
    description: 'How to check released grades, inspect awarded marks and lecturer remarks, and raise a formal marking dispute.',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['results', 'marks', 'remarks', 'feedback', 'review paper', 'marking dispute', 'remark'],
    featured: true,
    lastUpdated: '2026-12-07',
    steps: [
      'Open My results (/student/results) from the left navigation sidebar.',
      'Select a released examination to inspect your total score, per-question awarded marks, and any written lecturer remarks (feedback).',
      'If results show as pending or unreleased, your lecturer is still finalizing marking or moderating scores.',
      'If you have a substantiated concern regarding marking accuracy or academic fairness on a released paper, open Help & Support → Contact Support and select Academic Quality at MUST → Marking Dispute.',
    ],
    sections: [
      {
        heading: 'Platform Support vs. Academic Quality at MUST',
        paragraphs: [
          'Technical issues (such as a released result failing to load on screen) belong under ExamGuard Platform Support. Academic complaints—including marking disputes, examination fairness concerns, or lecturer conduct issues—are routed separately to Academic Quality at MUST.',
        ],
      },
    ],
    relatedSlugs: ['troubleshooting-missing-results', 'student-network-interruptions-submission'],
    defaultSupportDestination: 'ACADEMIC_QUALITY_MUST',
    defaultSupportCategory: 'MARKING_DISPUTE',
  },
  {
    slug: 'lecturer-dashboard-units-question-bank',
    title: 'Lecturer Dashboard, Assigned Units & Building the Question Bank',
    description: 'Manage your COD-allocated teaching units and author, organize, and edit reusable questions in the Question Bank.',
    category: 'lecturer-guide',
    roles: ['LECTURER'],
    keywords: ['lecturer dashboard', 'assigned units', 'question bank', 'create question', 'edit question', 'mcq'],
    featured: true,
    lastUpdated: '2026-12-06',
    steps: [
      'Sign in at /lecturer/login to open your Lecturer Overview (/lecturer/dashboard) and view your allocated units in the left sidebar.',
      'Click Units (/lecturer/units) or expand a unit (e.g., Y2S1) in the sidebar and choose Question Bank (/lecturer/units/:programmeUnitId/question-bank).',
      'Add new questions with clear problem statements, mark allocations, question types (objective options or structured written responses), and verified marking schemes.',
      'Edit or refine existing questions prior to assembling an examination paper; correct answers and marking schemes are encrypted separately at rest.',
    ],
    sections: [
      {
        heading: 'Unit Allocation Dependency',
        paragraphs: [
          'Teaching units appear in your sidebar once your Coordinator of Department (COD) assigns the programme unit offering to your lecturer profile for the active academic year and semester.',
        ],
      },
    ],
    relatedSlugs: ['lecturer-creating-scheduling-publishing-exams', 'cod-lecturer-unit-allocations'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    slug: 'lecturer-creating-scheduling-publishing-exams',
    title: 'Creating, Scheduling & Publishing Examinations',
    description: 'Assemble an examination from your Question Bank or exam upload workflow, set time windows, and publish to students.',
    category: 'lecturer-guide',
    roles: ['LECTURER'],
    keywords: ['create exam', 'schedule exam', 'publish exam', 'upload exam', 'exam window', 'duration'],
    featured: true,
    recentlyUpdated: true,
    lastUpdated: '2026-12-09',
    steps: [
      'From your assigned unit in the sidebar, click Create exam (/lecturer/units/:programmeUnitId/create-exam) or use Upload Exam (/lecturer/upload-exam).',
      'Select questions from your unit Question Bank, verify total marks, and configure the examination title and instructions.',
      'Set the scheduled start date/time, closing time, and attempt duration in minutes.',
      'Review all questions and answer keys carefully, then publish the examination so eligible students see it under My examinations.',
    ],
    sections: [
      {
        heading: 'Cryptographic Protection Upon Creation',
        paragraphs: [
          'ExamGuard encrypts question statements/options under the question master key and encrypts correct option IDs and marking schemes separately under the answer master key.',
        ],
      },
    ],
    warnings: [
      'Avoid modifying question structure once students have actively started attempts inside the examination window.',
    ],
    relatedSlugs: ['lecturer-dashboard-units-question-bank', 'lecturer-live-monitoring-invigilation', 'lecturer-marking-remarks-release'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    slug: 'lecturer-live-monitoring-invigilation',
    title: 'Monitoring Active Examinations & Camera Feed Troubleshooting',
    description: 'Use the Invigilation Schedule and Live Monitoring room to supervise active student feeds and review proctoring flags.',
    category: 'lecturer-guide',
    roles: ['LECTURER'],
    keywords: ['live monitoring', 'invigilation', 'camera feed', 'proctoring events', 'exam report', 'webrtc'],
    lastUpdated: '2026-12-08',
    steps: [
      'Open Invigilation schedule (/lecturer/invigilations) to see all examinations where you are assigned as an invigilator.',
      'Click Monitor Live (/lecturer/exams/:examId/monitor) during an active session to connect to the LiveKit room and view participating students.',
      'Inspect incoming proctoring alerts (such as multiple faces, no face, or tab switches) and record formal invigilation actions with clear reasons where required.',
      'After the session concludes, open the Exam Report (/lecturer/exams/:examId/report) to review attendance, submission completion, and integrity event summaries.',
    ],
    sections: [
      {
        heading: 'Troubleshooting Missing Student Camera Feeds',
        paragraphs: [
          'If a single student tile shows no video while others stream normally, check their proctoring event log for camera permission denials or network disconnects rather than refreshing your entire monitoring room.',
        ],
      },
    ],
    relatedSlugs: ['lecturer-creating-scheduling-publishing-exams', 'lecturer-marking-remarks-release', 'troubleshooting-camera-microphone'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'CAMERA_MICROPHONE',
  },
  {
    slug: 'lecturer-marking-remarks-release',
    title: 'Marking Written Responses, Adding Remarks & Releasing Results',
    description: 'Grade subjective answers in the Marking Centre, attach constructive feedback remarks, and publish final scores.',
    category: 'lecturer-guide',
    roles: ['LECTURER'],
    keywords: ['marking centre', 'grade written responses', 'lecturer remarks', 'release results', 'publish grades'],
    featured: true,
    lastUpdated: '2026-12-07',
    steps: [
      'Open Marking centre (/lecturer/marking) from the sidebar and select the examination you wish to grade (/lecturer/exams/:examId/mark).',
      'Review objective auto-scored items alongside written student responses.',
      'Enter awarded marks within the maximum question mark limit and write clear lecturer remarks explaining mark allocations or deductions.',
      'Once all submitted attempts are marked and verified, release the results so students can view their scores and remarks under My results.',
    ],
    relatedSlugs: ['lecturer-live-monitoring-invigilation', 'student-results-review-remarks'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    slug: 'cod-dashboard-academic-oversight',
    title: 'COD Dashboard & Departmental Academic Oversight',
    description: 'Monitor school-wide examination readiness, performance metrics, and priority interventions from the COD workspace.',
    category: 'cod-guide',
    roles: ['COD'],
    keywords: ['cod dashboard', 'school overview', 'performance', 'interventions', 'departmental oversight'],
    featured: true,
    lastUpdated: '2026-12-08',
    steps: [
      'Sign in at /cod/login to view School overview (/cod/dashboard) with key departmental indicators.',
      'Expand Performance & actions (/cod/performance) in the sidebar to inspect Examination performance, Current lecturer allocations, and Priority academic and staffing interventions.',
      'Review Lecturers & reps (/cod/people) to verify active teaching staff and class representatives within your department.',
      'Monitor Academic quality (/cod/academic-quality) to review and respond to academic quality tickets scoped to your school.',
    ],
    relatedSlugs: ['cod-lecturer-unit-allocations', 'admin-users-academics-oversight'],
    defaultSupportDestination: 'ACADEMIC_QUALITY_MUST',
    defaultSupportCategory: 'EXAM_ADMINISTRATION',
  },
  {
    slug: 'cod-lecturer-unit-allocations',
    title: 'Assigning Units to Lecturers by Academic Year & Semester',
    description: 'How Coordinators of Department allocate programme units to lecturers and monitor examination preparation.',
    category: 'cod-guide',
    roles: ['COD'],
    keywords: ['assign units', 'lecturer allocations', 'academic year', 'semester', 'programme unit'],
    featured: true,
    recentlyUpdated: true,
    lastUpdated: '2026-12-09',
    steps: [
      'Open Assign units (/cod/assignments) from the COD workspace sidebar.',
      'Filter offerings by academic year, semester, programme, and year of study.',
      'Select an available lecturer from your department and assign them to the target programme unit offering.',
      'Confirm the updated allocation under Performance & actions → Current lecturer allocations so the lecturer immediately gains Question Bank and exam creation access for that unit.',
    ],
    relatedSlugs: ['cod-dashboard-academic-oversight', 'lecturer-dashboard-units-question-bank'],
    defaultSupportDestination: 'ACADEMIC_QUALITY_MUST',
    defaultSupportCategory: 'ACADEMIC_PROCEDURE',
  },
  {
    slug: 'admin-users-academics-oversight',
    title: 'Managing Users, Roles, Academic Structures & Support Reports',
    description: 'Administrator guide to approving user registrations, configuring schools/programmes/units, and resolving support tickets.',
    category: 'admin-guide',
    roles: ['ADMIN'],
    keywords: ['admin dashboard', 'users', 'approve accounts', 'academics', 'schools', 'programmes', 'support inbox'],
    featured: true,
    lastUpdated: '2026-12-09',
    steps: [
      'Open Administration (/admin/dashboard) after signing in at /admin/login to review pending account approvals and institutional activity.',
      'Navigate to Users (/admin/users) to review pending Student, Lecturer, and COD registrations, verify academic metadata, and approve or reject accounts.',
      'Navigate to Academics (/admin/academics) to configure schools, programmes, course units, academic years, and active semester dates.',
      'Open Support inbox (/admin/support) to filter and respond to both ExamGuard Platform Support and Academic Quality at MUST tickets.',
    ],
    sections: [
      {
        heading: 'Audit Trail & Role Separation',
        paragraphs: [
          'Account reviews, role changes, and support ticket status updates are recorded in the AuditLog table with timestamps and actor identifiers for institutional accountability.',
        ],
      },
    ],
    relatedSlugs: ['getting-started-account-approval', 'cod-dashboard-academic-oversight'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    slug: 'troubleshooting-login-access',
    title: 'Troubleshooting Login Failures & Account Access Errors',
    description: 'Resolve invalid credentials, unverified email blocks, pending approval states, and expired sessions.',
    category: 'technical-support',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    keywords: ['login failed', 'cannot login', 'password', 'unauthorized', 'email not verified', 'pending review'],
    lastUpdated: '2026-12-06',
    steps: [
      'Confirm you are using the login page for your exact role (/student/login, /lecturer/login, /cod/login, or /admin/login).',
      'Check for accidental leading/trailing spaces in your email address and verify Caps Lock is off.',
      'If prompted that your email is unverified, visit /resend-verification and complete the link sent to your inbox.',
      'If your account status is pending institutional approval, contact your department or submit an ExamGuard Platform Support request.',
    ],
    relatedSlugs: ['getting-started-account-approval', 'security-account-protection'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'LOGIN_ACCOUNT_ACCESS',
  },
  {
    slug: 'troubleshooting-camera-microphone',
    title: 'Fixing Camera Detection & Microphone Permission Issues',
    description: 'Step-by-step browser and operating system checks when ExamGuard cannot detect your webcam or microphone.',
    category: 'technical-support',
    roles: ['STUDENT', 'LECTURER'],
    keywords: ['camera not working', 'microphone not working', 'device not found', 'permission denied', 'webcam'],
    featured: true,
    lastUpdated: '2026-12-08',
    steps: [
      'Close other applications that lock the camera or microphone (such as Zoom, Microsoft Teams, OBS, or another browser tab).',
      'Click the padlock/site-settings icon in your browser address bar and set both Camera and Microphone to Allow for the ExamGuard site.',
      'Verify in your operating system privacy settings (Windows Privacy, macOS Security & Privacy, or Linux/browser device selector) that the browser has hardware access.',
      'Reload the examination page and confirm the live preview appears before starting.',
    ],
    relatedSlugs: ['student-camera-mic-proctoring', 'troubleshooting-browser-exam-loading'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'CAMERA_MICROPHONE',
  },
  {
    slug: 'troubleshooting-browser-exam-loading',
    title: 'Browser Compatibility & Examination Loading Problems',
    description: 'Supported browsers, network/CORS requirements, and resolving blank or stuck examination screens.',
    category: 'technical-support',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    keywords: ['browser compatibility', 'exam not loading', 'blank page', 'chrome', 'firefox', 'edge'],
    lastUpdated: '2026-12-06',
    steps: [
      'Use an up-to-date desktop version of Google Chrome, Microsoft Edge, or Mozilla Firefox with JavaScript and WebCrypto enabled.',
      'Disable aggressive script-blocking or privacy extensions on the ExamGuard domain, as they can block WebRTC streams or WebCrypto decryption.',
      'Perform a standard reload (Ctrl+R / Cmd+R) and ensure your device clock is synchronized automatically with network time (clock skew beyond 30 seconds causes signed exam requests to be rejected).',
    ],
    warnings: [
      'Ensure your system clock is set to Automatic date & time. ExamGuard enforces a strict 30-second clock-skew window on HMAC-signed examination requests.',
    ],
    relatedSlugs: ['troubleshooting-network-frozen-submission', 'security-exam-cryptography'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'PLATFORM_BUG',
  },
  {
    slug: 'troubleshooting-network-frozen-submission',
    title: 'Recovering from Frozen Pages, Internet Drops & Submission Errors',
    description: 'How to safely recover an active exam session without triggering replay blocks or losing saved work.',
    category: 'technical-support',
    roles: ['STUDENT'],
    keywords: ['frozen examination page', 'submission failure', 'replay error', 'network drop', 'stuck submitting'],
    lastUpdated: '2026-12-10',
    steps: [
      'Wait 10–15 seconds for in-flight requests to settle if your connection briefly stalls.',
      'If the interface remains unresponsive, reload the single active tab—do not open a second tab to the same exam.',
      'Verify your connection stability, review saved answer indicators, and click Submit Examination once.',
      'If submission still returns an error, capture the error message and immediately open a Platform Support ticket with your exam reference.',
    ],
    relatedSlugs: ['student-network-interruptions-submission', 'troubleshooting-browser-exam-loading'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'SUBMISSION_FAILURE',
  },
  {
    slug: 'troubleshooting-missing-results',
    title: 'Why Are My Notifications or Examination Results Missing?',
    description: 'Understand notification polling intervals, result release workflows, and how to check unit enrollment alignment.',
    category: 'technical-support',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    keywords: ['missing results', 'results unavailable', 'missing notifications', 'bell icon', 'unreleased'],
    lastUpdated: '2026-12-07',
    steps: [
      'Click the bell icon in the top-right header to open the Notification Center (updates refresh automatically every 20 seconds).',
      'For examination results, confirm that the examination window has closed and the lecturer has completed marking and released scores.',
      'Check My units (/student/units) to ensure the unit belongs to your active academic semester.',
      'If a cohort has received results for a unit you sat and yours is missing, submit a Platform Support ticket with the unit code.',
    ],
    relatedSlugs: ['student-results-review-remarks', 'student-dashboard-schedules'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    slug: 'security-account-protection',
    title: 'Account Security, Session Tokens & Responsible Platform Usage',
    description: 'How ExamGuard authenticates sessions, enforces role-based access control, and expects responsible academic conduct.',
    category: 'security-privacy',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    keywords: ['account security', 'jwt', 'rbac', 'responsible usage', 'suspicious activity', 'password security'],
    featured: true,
    lastUpdated: '2026-12-08',
    steps: [
      'Never share your ExamGuard password, verification links, or active browser session with another person.',
      'Always click Sign out in the bottom-left sidebar when finishing work on a shared or laboratory computer.',
      'Report suspected unauthorized account access or suspicious examination activity immediately via Contact Support.',
    ],
    sections: [
      {
        heading: 'Backend Role-Based Authorization',
        paragraphs: [
          'Every ExamGuard API route is protected by JWT authentication and server-side role and ownership checks. Students can only access their own attempts, results, and support tickets; lecturers and CODs are restricted to their assigned units and departmental scope.',
        ],
      },
    ],
    relatedSlugs: ['security-exam-cryptography', 'security-camera-privacy'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'LOGIN_ACCOUNT_ACCESS',
  },
  {
    slug: 'security-exam-cryptography',
    title: 'How ExamGuard Protects Examination Questions, Answers & Records',
    description: 'Technical overview of AES-256-GCM encryption, per-attempt key derivation, and HMAC-SHA256 request signing.',
    category: 'security-privacy',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    keywords: ['encryption', 'aes-256-gcm', 'hmac', 'data protection', 'examination records', 'replay protection'],
    lastUpdated: '2026-12-09',
    sections: [
      {
        heading: 'Encryption at Rest and Per-Attempt Delivery',
        paragraphs: [
          'Examination questions are encrypted at rest using AES-256-GCM under a dedicated question master key, while answer keys and marking schemes are encrypted separately under an isolated answer master key that is never derived for student sessions.',
          'When a student begins an authorized attempt, the backend derives attempt-scoped AES-256-GCM and HMAC-SHA256 keys via HKDF-SHA256 tied strictly to (examId, attemptId).',
        ],
      },
      {
        heading: 'Tamper & Replay Detection',
        paragraphs: [
          'Answer persistence and submission requests are authenticated with HMAC-SHA256 signatures, validated against a 30-second timestamp window, and checked against an atomic monotonic sequence counter to reject replayed or out-of-order packets.',
        ],
      },
    ],
    relatedSlugs: ['security-account-protection', 'security-camera-privacy'],
    defaultSupportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    defaultSupportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    slug: 'security-camera-privacy',
    title: 'Camera & Microphone Privacy, Examination Monitoring & Reporting Abuse',
    description: 'Transparency on when camera/audio streams are active, who can observe live sessions, and how to report concerns.',
    category: 'security-privacy',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    keywords: ['privacy', 'camera privacy', 'microphone permissions', 'monitoring', 'report suspicious activity'],
    lastUpdated: '2026-12-08',
    sections: [
      {
        heading: 'When Monitoring Is Active',
        paragraphs: [
          'ExamGuard only requests camera and microphone access inside active proctored examination rooms. Browsing your dashboard, units, results, or Help Center never activates your webcam or microphone.',
        ],
      },
      {
        heading: 'Restricted Access & Reporting Concerns',
        paragraphs: [
          'Live monitoring rooms and proctoring event logs are accessible only to the student owning the attempt, lecturers explicitly assigned as invigilators for that examination, and authorized institutional administrators.',
          'If you observe any misuse of monitoring tools or unfair examination administration, report it immediately through Contact Support → Academic Quality at MUST.',
        ],
      },
    ],
    relatedSlugs: ['student-camera-mic-proctoring', 'security-account-protection'],
    defaultSupportDestination: 'ACADEMIC_QUALITY_MUST',
    defaultSupportCategory: 'EXAM_FAIRNESS',
  },
];

export const HELP_FAQS: HelpFaq[] = [
  {
    id: 'faq-camera-not-working',
    question: 'Why is my camera not working?',
    answer:
      'Camera detection usually fails when another application (such as Zoom, Teams, or another browser tab) is actively holding the webcam, or when browser site permissions for Camera are blocked. Close other video apps, click the padlock icon in your browser address bar to allow Camera and Microphone access, and reload the examination page.',
    category: 'technical-support',
    roles: ['STUDENT', 'LECTURER'],
    keywords: ['camera', 'webcam', 'not working', 'permission', 'video'],
    relatedArticleSlugs: ['troubleshooting-camera-microphone', 'student-camera-mic-proctoring'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'CAMERA_MICROPHONE',
  },
  {
    id: 'faq-access-examination',
    question: 'How do I access my examination?',
    answer:
      'Sign in to your Student workspace, open My examinations (/student/exams) from the left sidebar, locate your scheduled paper during its active time window, and click Enter Examination. Read the instructions and grant camera/microphone permissions to begin.',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['access', 'enter examination', 'start exam', 'schedule'],
    relatedArticleSlugs: ['student-accessing-taking-exams', 'student-dashboard-schedules'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    id: 'faq-internet-disconnects',
    question: 'What happens if my internet disconnects?',
    answer:
      'Responses you have already answered and saved are persisted on the ExamGuard server per question. Stay on the single active tab while your connection recovers—do not open duplicate tabs. Once reconnected, verify your saved answers and submit before the exam timer ends. If an outage blocks submission, open a Platform Support ticket immediately.',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['internet', 'disconnect', 'offline', 'wifi', 'connection lost'],
    relatedArticleSlugs: ['student-network-interruptions-submission', 'troubleshooting-network-frozen-submission'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'EXAM_INTERRUPTION',
  },
  {
    id: 'faq-submit-examination',
    question: 'How do I submit my examination?',
    answer:
      'Use the question navigator to review that all intended questions show saved responses, then click Submit Examination and confirm your submission. If the countdown timer reaches zero first, ExamGuard automatically finalizes your saved responses.',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['submit', 'finish exam', 'final submission', 'timer'],
    relatedArticleSlugs: ['student-network-interruptions-submission', 'student-accessing-taking-exams'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'SUBMISSION_FAILURE',
  },
  {
    id: 'faq-results-unavailable',
    question: 'Why are my results unavailable?',
    answer:
      'Examination results remain hidden until the examination window has ended, all written answers have been graded in the Marking Centre, and your lecturer has formally released the results. Once released, they appear automatically under My results (/student/results).',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['results unavailable', 'grades missing', 'pending results', 'release'],
    relatedArticleSlugs: ['student-results-review-remarks', 'troubleshooting-missing-results'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    id: 'faq-review-submitted-paper',
    question: 'How can I review my submitted examination paper?',
    answer:
      'Once your lecturer releases the examination results, open My results (/student/results) and select the completed examination to view your awarded marks per question and any written lecturer remarks.',
    category: 'student-guide',
    roles: ['STUDENT'],
    keywords: ['review paper', 'submitted paper', 'lecturer remarks', 'feedback'],
    relatedArticleSlugs: ['student-results-review-remarks'],
    supportDestination: 'ACADEMIC_QUALITY_MUST',
    supportCategory: 'MARKING_DISPUTE',
  },
  {
    id: 'faq-create-examination',
    question: 'How do I create an examination?',
    answer:
      'In the Lecturer workspace, expand your COD-assigned unit in the left sidebar, add questions in the Question Bank, and click Create exam (/lecturer/units/:programmeUnitId/create-exam) or Upload Exam. Select your questions, configure the schedule and duration, and publish the paper.',
    category: 'lecturer-guide',
    roles: ['LECTURER'],
    keywords: ['create examination', 'publish exam', 'question bank', 'lecturer'],
    relatedArticleSlugs: ['lecturer-creating-scheduling-publishing-exams', 'lecturer-dashboard-units-question-bank'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    id: 'faq-assign-units-lecturers',
    question: 'How do I assign units to lecturers?',
    answer:
      'Sign in as Coordinator of Department (COD), open Assign units (/cod/assignments), filter by academic year, semester, and programme, and allocate the unit offering to a lecturer in your department. The unit then appears immediately in that lecturer’s sidebar.',
    category: 'cod-guide',
    roles: ['COD'],
    keywords: ['assign units', 'allocate lecturer', 'cod', 'semester'],
    relatedArticleSlugs: ['cod-lecturer-unit-allocations', 'cod-dashboard-academic-oversight'],
    supportDestination: 'ACADEMIC_QUALITY_MUST',
    supportCategory: 'ACADEMIC_PROCEDURE',
  },
  {
    id: 'faq-platform-vs-academic-quality',
    question: 'Should I choose ExamGuard Platform Support or Academic Quality at MUST?',
    answer:
      'Choose ExamGuard Platform Support for technical issues such as login errors, camera/microphone problems, frozen screens, or submission failures. Choose Academic Quality at MUST for academic governance concerns such as marking disputes, examination fairness complaints, lecturer conduct concerns, or academic procedures.',
    category: 'faqs',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    keywords: ['platform support', 'academic quality', 'must', 'ticket destination', 'marking dispute'],
    relatedArticleSlugs: ['student-results-review-remarks', 'security-camera-privacy'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'TECHNICAL_ASSISTANCE',
  },
  {
    id: 'faq-clock-skew-error',
    question: 'Why did my exam say request expired or clock skew exceeded?',
    answer:
      'ExamGuard signs every examination save/submit request with a timestamp and allows a maximum 30-second clock difference between your device and the server. Enable automatic date and time synchronization in your operating system settings and reload the examination page.',
    category: 'technical-support',
    roles: ['STUDENT'],
    keywords: ['clock skew', 'request expired', 'timestamp', 'hmac'],
    relatedArticleSlugs: ['troubleshooting-browser-exam-loading', 'security-exam-cryptography'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'EXAM_INTERRUPTION',
  },
  {
    id: 'faq-approve-pending-accounts',
    question: 'How are new student, lecturer, and COD registrations approved?',
    answer:
      'After a user registers and verifies their email address, institutional Administrators review their registration details under Administration → Users (/admin/users) and approve or reject the account with recorded academic metadata.',
    category: 'admin-guide',
    roles: ['ADMIN', 'COD'],
    keywords: ['approve users', 'pending account', 'admin users', 'verification'],
    relatedArticleSlugs: ['admin-users-academics-oversight', 'getting-started-account-approval'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'LOGIN_ACCOUNT_ACCESS',
  },
  {
    id: 'faq-who-sees-webcam',
    question: 'Who can view my webcam feed and proctoring logs?',
    answer:
      'Your webcam and microphone are only active inside proctored examination rooms. Live video and proctoring event logs are strictly restricted to you, lecturers assigned as invigilators for that examination, and authorized institutional administrators.',
    category: 'security-privacy',
    roles: ['STUDENT', 'LECTURER', 'COD', 'ADMIN'],
    keywords: ['privacy', 'webcam access', 'invigilator', 'proctoring logs'],
    relatedArticleSlugs: ['security-camera-privacy', 'student-camera-mic-proctoring'],
    supportDestination: 'EXAMGUARD_PLATFORM_SUPPORT',
    supportCategory: 'TECHNICAL_ASSISTANCE',
  },
];
""",
    "src/components/help/ContactSupportModal.tsx": """
import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  Send,
  Wrench,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  SUPPORT_CATEGORIES_BY_DESTINATION,
  SUPPORT_DESTINATION_META,
  supportService,
} from '../../services/support';
import type {
  SupportCategory,
  SupportDestination,
  SupportTicket,
  SupportTicketPriority,
} from '../../types/support';

interface ContactSupportModalProps {
  open: boolean;
  onClose: () => void;
  initialDestination?: SupportDestination;
  initialCategory?: SupportCategory;
  initialSubject?: string;
  onCreated?: (ticket: SupportTicket) => void;
}

export default function ContactSupportModal({
  open,
  onClose,
  initialDestination = 'EXAMGUARD_PLATFORM_SUPPORT',
  initialCategory,
  initialSubject = '',
  onCreated,
}: ContactSupportModalProps) {
  const { user } = useAuth();
  const [destination, setDestination] = useState<SupportDestination>(initialDestination);
  const [category, setCategory] = useState<SupportCategory>(
    initialCategory ?? SUPPORT_CATEGORIES_BY_DESTINATION[initialDestination][0].value,
  );
  const [priority, setPriority] = useState<SupportTicketPriority>('NORMAL');
  const [examReference, setExamReference] = useState('');
  const [subject, setSubject] = useState(initialSubject);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTicket, setCreatedTicket] = useState<SupportTicket | null>(null);

  useEffect(() => {
    if (!open) return;
    setDestination(initialDestination);
    const validCategories = SUPPORT_CATEGORIES_BY_DESTINATION[initialDestination];
    const matched = validCategories.find((c) => c.value === initialCategory);
    setCategory(matched ? matched.value : validCategories[0].value);
    setSubject(initialSubject);
    setDescription('');
    setExamReference('');
    setPriority('NORMAL');
    setError(null);
    setCreatedTicket(null);
  }, [open, initialDestination, initialCategory, initialSubject]);

  if (!open) return null;

  function handleDestinationSwitch(next: SupportDestination) {
    setDestination(next);
    const list = SUPPORT_CATEGORIES_BY_DESTINATION[next];
    if (!list.some((item) => item.value === category)) {
      setCategory(list[0].value);
    }
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (subject.trim().length < 5) {
      setError('Please enter a subject of at least 5 characters.');
      return;
    }
    if (description.trim().length < 15) {
      setError('Please provide at least 15 characters describing your issue or concern.');
      return;
    }

    setSubmitting(true);
    try {
      const ticket = await supportService.createTicket({
        destination,
        category,
        subject: subject.trim(),
        description: description.trim(),
        priority,
        examReference: examReference.trim() || undefined,
      });
      setCreatedTicket(ticket);
      onCreated?.(ticket);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit your support request right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const availableCategories = SUPPORT_CATEGORIES_BY_DESTINATION[destination];

  return (
    <div
      className="help-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-support-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="help-modal-panel">
        <div className="help-modal-header">
          <div>
            <span className="help-eyebrow">AUTHENTICATED SUPPORT DESK</span>
            <h2 id="contact-support-modal-title">Contact Support</h2>
          </div>
          <button
            type="button"
            className="help-icon-btn"
            aria-label="Close modal"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {createdTicket ? (
          <div className="help-modal-success">
            <div className="help-success-badge">
              <CheckCircle2 size={28} />
            </div>
            <h3>Support Request Submitted</h3>
            <p>
              Your request has been routed to{' '}
              <strong>{SUPPORT_DESTINATION_META[createdTicket.destination].label}</strong>.
            </p>
            <div className="help-ref-box">
              <span>Ticket Reference Number</span>
              <strong>{createdTicket.referenceNumber}</strong>
            </div>
            <div className="help-modal-success-actions">
              <Link
                to={`/help/tickets/${createdTicket.id}`}
                className="help-btn help-btn-primary"
                onClick={onClose}
              >
                Open Ticket Conversation
                <ArrowRight size={16} />
              </Link>
              <Link
                to="/help/tickets"
                className="help-btn help-btn-secondary"
                onClick={onClose}
              >
                View My Support History
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="help-modal-form">
            <div className="help-destination-selector" role="radiogroup" aria-label="Support destination">
              {(
                ['EXAMGUARD_PLATFORM_SUPPORT', 'ACADEMIC_QUALITY_MUST'] as SupportDestination[]
              ).map((destKey) => {
                const meta = SUPPORT_DESTINATION_META[destKey];
                const active = destination === destKey;
                const Icon = destKey === 'EXAMGUARD_PLATFORM_SUPPORT' ? Wrench : GraduationCap;
                return (
                  <button
                    key={destKey}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`help-dest-card ${active ? 'is-selected' : ''}`}
                    onClick={() => handleDestinationSwitch(destKey)}
                  >
                    <div className="help-dest-card-head">
                      <span className="help-dest-icon">
                        <Icon size={18} />
                      </span>
                      <div>
                        <strong>{meta.label}</strong>
                        <small>{meta.tagline}</small>
                      </div>
                    </div>
                    <p>{meta.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="help-requester-strip">
              <div>
                <span>Submitting as</span>
                <strong>{user?.fullName ?? 'Authenticated User'}</strong>
              </div>
              <div>
                <span>Account Email</span>
                <strong>{user?.email ?? '—'}</strong>
              </div>
              <div>
                <span>Role</span>
                <strong className="help-role-pill">{user?.role ?? 'USER'}</strong>
              </div>
            </div>

            {error && (
              <div className="help-alert help-alert-error" role="alert">
                <AlertCircle size={17} />
                <span>{error}</span>
              </div>
            )}

            <div className="help-form-grid">
              <label className="help-field">
                <span>Request Category *</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportCategory)}
                  required
                >
                  {availableCategories.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="help-field">
                <span>Urgency / Priority</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                >
                  <option value="LOW">Low — General inquiry</option>
                  <option value="NORMAL">Normal — Standard review</option>
                  <option value="HIGH">High — Time-sensitive</option>
                  <option value="URGENT">Urgent — Active exam blocking</option>
                </select>
              </label>
            </div>

            <div className="help-form-grid">
              <label className="help-field">
                <span>Subject *</span>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={
                    destination === 'EXAMGUARD_PLATFORM_SUPPORT'
                      ? 'e.g., Webcam blocked during CSC 3102 mid-semester exam'
                      : 'e.g., Request for marking review on BIT 2204 Paper'
                  }
                  maxLength={160}
                  required
                />
              </label>

              <label className="help-field">
                <span>Examination / Unit Reference (optional)</span>
                <input
                  type="text"
                  value={examReference}
                  onChange={(e) => setExamReference(e.target.value)}
                  placeholder="e.g., CSC 3102 · Main Exam"
                  maxLength={120}
                />
              </label>
            </div>

            <label className="help-field">
              <span>Detailed Description *</span>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Include what happened, when it occurred, any error text displayed, and steps you already tried..."
                maxLength={5000}
                required
              />
            </label>

            <div className="help-modal-actions">
              <button type="button" className="help-btn help-btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="help-btn help-btn-primary"
                disabled={submitting}
              >
                <Send size={15} />
                <span>{submitting ? 'Submitting Request…' : 'Submit Support Request'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
""",
    "src/components/help/SupportInboxWorkspace.tsx": """
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Filter,
  Inbox,
  RefreshCw,
  Search,
  Send,
  UserCheck,
} from 'lucide-react';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_DESTINATION_META,
  SUPPORT_STATUS_LABELS,
  supportService,
} from '../../services/support';
import type {
  SupportCategory,
  SupportDestination,
  SupportTicket,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../types/support';

interface SupportInboxWorkspaceProps {
  mode: 'ADMIN' | 'COD';
}

export default function SupportInboxWorkspace({ mode }: SupportInboxWorkspaceProps) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [destinationFilter, setDestinationFilter] = useState<SupportDestination | ''>(
    mode === 'COD' ? 'ACADEMIC_QUALITY_MUST' : '',
  );
  const [categoryFilter, setCategoryFilter] = useState<SupportCategory | ''>('');
  const [statusFilter, setStatusFilter] = useState<SupportTicketStatus | ''>('');
  const [searchQuery, setSearchQuery] = useState('');

  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadInbox = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const data = await supportService.listInboxTickets({
        destination: mode === 'COD' ? 'ACADEMIC_QUALITY_MUST' : destinationFilter,
        category: categoryFilter,
        status: statusFilter,
        search: searchQuery,
      });
      setTickets(data);
      if (data.length > 0 && (!selectedId || !data.some((t) => t.id === selectedId))) {
        setSelectedId(data[0].id);
      } else if (data.length === 0) {
        setSelectedId(null);
        setActiveTicket(null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load support queue.');
    } finally {
      setLoadingList(false);
    }
  }, [mode, destinationFilter, categoryFilter, statusFilter, searchQuery, selectedId]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setLoadingDetail(true);
    supportService
      .getTicket(selectedId)
      .then((detail) => {
        if (active) setActiveTicket(detail);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load ticket details.');
        }
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  async function handleReply(e: FormEvent) {
    e.preventDefault();
    if (!activeTicket || !replyBody.trim()) return;
    setSendingReply(true);
    setNotice(null);
    setError(null);
    try {
      await supportService.addMessage(activeTicket.id, replyBody.trim());
      setReplyBody('');
      const refreshed = await supportService.getTicket(activeTicket.id);
      setActiveTicket(refreshed);
      await loadInbox();
      setNotice('Reply sent and requester notified.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send reply.');
    } finally {
      setSendingReply(false);
    }
  }

  async function handleStatusChange(
    nextStatus: SupportTicketStatus,
    nextPriority?: SupportTicketPriority,
  ) {
    if (!activeTicket) return;
    setUpdatingStatus(true);
    setNotice(null);
    setError(null);
    try {
      await supportService.updateStatus(activeTicket.id, {
        status: nextStatus,
        priority: nextPriority,
      });
      const refreshed = await supportService.getTicket(activeTicket.id);
      setActiveTicket(refreshed);
      await loadInbox();
      setNotice(`Ticket updated to ${SUPPORT_STATUS_LABELS[nextStatus]}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update ticket status.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  const openCount = tickets.filter((t) => t.status === 'OPEN').length;
  const inProgressCount = tickets.filter((t) => t.status === 'IN_PROGRESS').length;

  return (
    <div className="help-page">
      <div className="help-inbox-summary-bar">
        <div className="help-stat-chip">
          <span>Visible Queue</span>
          <strong>{tickets.length}</strong>
        </div>
        <div className="help-stat-chip">
          <span>Open</span>
          <strong>{openCount}</strong>
        </div>
        <div className="help-stat-chip">
          <span>In Progress</span>
          <strong>{inProgressCount}</strong>
        </div>
        <button
          type="button"
          className="help-btn help-btn-secondary"
          onClick={() => void loadInbox()}
          disabled={loadingList}
        >
          <RefreshCw size={15} className={loadingList ? 'help-spin' : ''} />
          <span>Refresh Queue</span>
        </button>
      </div>

      <div className="help-inbox-filters">
        <div className="help-search-input-wrap">
          <Search size={16} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search reference, subject, exam code, or requester..."
            aria-label="Search tickets"
          />
        </div>

        {mode === 'ADMIN' && (
          <select
            value={destinationFilter}
            onChange={(e) => setDestinationFilter(e.target.value as SupportDestination | '')}
            aria-label="Filter by destination"
          >
            <option value="">All Destinations</option>
            <option value="EXAMGUARD_PLATFORM_SUPPORT">ExamGuard Platform Support</option>
            <option value="ACADEMIC_QUALITY_MUST">Academic Quality at MUST</option>
          </select>
        )}

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as SupportCategory | '')}
          aria-label="Filter by category"
        >
          <option value="">All Categories</option>
          {Object.entries(SUPPORT_CATEGORY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as SupportTicketStatus | '')}
          aria-label="Filter by status"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">Open</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      {error && (
        <div className="help-alert help-alert-error" role="alert">
          <AlertCircle size={17} />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="help-alert help-alert-success" role="status">
          <CheckCircle2 size={17} />
          <span>{notice}</span>
        </div>
      )}

      <div className="help-inbox-layout">
        <div className="help-inbox-list" aria-label="Ticket queue">
          {loadingList ? (
            <div className="help-empty-card">Loading authorized support tickets…</div>
          ) : tickets.length === 0 ? (
            <div className="help-empty-card">
              <Inbox size={26} />
              <h4>No matching tickets</h4>
              <p>
                {mode === 'COD'
                  ? 'No Academic Quality at MUST tickets currently match your departmental scope and filters.'
                  : 'No support requests match the current filter criteria.'}
              </p>
            </div>
          ) : (
            tickets.map((ticket) => {
              const selected = ticket.id === selectedId;
              return (
                <button
                  key={ticket.id}
                  type="button"
                  className={`help-inbox-item ${selected ? 'is-selected' : ''}`}
                  onClick={() => {
                    setSelectedId(ticket.id);
                    setNotice(null);
                  }}
                >
                  <div className="help-inbox-item-top">
                    <span className="help-ticket-ref">{ticket.referenceNumber}</span>
                    <span className={`help-status-badge status-${ticket.status.toLowerCase()}`}>
                      {SUPPORT_STATUS_LABELS[ticket.status]}
                    </span>
                  </div>
                  <strong>{ticket.subject}</strong>
                  <div className="help-inbox-item-meta">
                    <span
                      className={`help-dest-badge dest-${ticket.destination.toLowerCase()}`}
                    >
                      {SUPPORT_DESTINATION_META[ticket.destination].shortLabel}
                    </span>
                    <span>{SUPPORT_CATEGORY_LABELS[ticket.category]}</span>
                  </div>
                  <div className="help-inbox-item-foot">
                    <span>
                      {ticket.requester?.fullName ?? 'Requester'} ({ticket.requesterRole})
                    </span>
                    <small>{new Date(ticket.updatedAt).toLocaleDateString()}</small>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="help-inbox-detail">
          {!selectedId ? (
            <div className="help-empty-card">
              <Filter size={26} />
              <h4>Select a ticket to inspect</h4>
              <p>Choose a support request from the queue to view full history and respond.</p>
            </div>
          ) : loadingDetail || !activeTicket ? (
            <div className="help-empty-card">Loading ticket conversation…</div>
          ) : (
            <div className="help-ticket-detail-card">
              <div className="help-ticket-detail-header">
                <div>
                  <div className="help-ticket-badges">
                    <span className="help-ticket-ref">{activeTicket.referenceNumber}</span>
                    <span
                      className={`help-dest-badge dest-${activeTicket.destination.toLowerCase()}`}
                    >
                      {SUPPORT_DESTINATION_META[activeTicket.destination].label}
                    </span>
                    <span className="help-category-pill">
                      {SUPPORT_CATEGORY_LABELS[activeTicket.category]}
                    </span>
                  </div>
                  <h3>{activeTicket.subject}</h3>
                </div>

                <div className="help-status-controls">
                  <label>
                    <span>Status</span>
                    <select
                      value={activeTicket.status}
                      disabled={updatingStatus}
                      onChange={(e) =>
                        void handleStatusChange(e.target.value as SupportTicketStatus)
                      }
                    >
                      <option value="OPEN">Open</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="RESOLVED">Resolved</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </label>

                  <label>
                    <span>Priority</span>
                    <select
                      value={activeTicket.priority}
                      disabled={updatingStatus}
                      onChange={(e) =>
                        void handleStatusChange(
                          activeTicket.status,
                          e.target.value as SupportTicketPriority,
                        )
                      }
                    >
                      <option value="LOW">Low</option>
                      <option value="NORMAL">Normal</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="help-requester-details-grid">
                <div>
                  <span>Requester</span>
                  <strong>
                    {activeTicket.requester?.fullName} ({activeTicket.requesterRole})
                  </strong>
                  <small>{activeTicket.requester?.email}</small>
                </div>
                <div>
                  <span>School / Scope</span>
                  <strong>{activeTicket.schoolName ?? 'Institutional Scope'}</strong>
                  <small>
                    <Clock size={12} /> Opened {new Date(activeTicket.createdAt).toLocaleString()}
                  </small>
                </div>
                <div>
                  <span>Exam / Unit Reference</span>
                  <strong>{activeTicket.examReference || 'Not specified'}</strong>
                  {activeTicket.assignedTo && (
                    <small>
                      <UserCheck size={12} /> Handler: {activeTicket.assignedTo.fullName}
                    </small>
                  )}
                </div>
              </div>

              <div className="help-thread-list">
                {(activeTicket.messages ?? []).map((msg) => (
                  <article
                    key={msg.id}
                    className={`help-thread-msg ${msg.isStaffNote ? 'is-staff' : 'is-requester'}`}
                  >
                    <div className="help-thread-msg-head">
                      <div>
                        <strong>{msg.sender?.fullName ?? 'Participant'}</strong>
                        <span className="help-role-pill">
                          {msg.isStaffNote ? `${msg.senderRole} · Staff` : msg.senderRole}
                        </span>
                      </div>
                      <time>{new Date(msg.createdAt).toLocaleString()}</time>
                    </div>
                    <p>{msg.body}</p>
                  </article>
                ))}
              </div>

              <form onSubmit={handleReply} className="help-reply-form">
                <label className="help-field">
                  <span>Official Response</span>
                  <textarea
                    rows={3}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write a clear response to the requester. Submitting will notify them in ExamGuard..."
                    required
                  />
                </label>
                <div className="help-reply-actions">
                  <button
                    type="submit"
                    className="help-btn help-btn-primary"
                    disabled={sendingReply || !replyBody.trim()}
                  >
                    <Send size={15} />
                    <span>{sendingReply ? 'Sending Reply…' : 'Send Staff Reply'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
""",
    "src/pages/help/HelpCenter.tsx": """
import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  ChevronDown,
  Clock,
  Compass,
  FileText,
  GraduationCap,
  HelpCircle,
  Inbox,
  LifeBuoy,
  Lock,
  MessageSquarePlus,
  Search,
  Shield,
  ThumbsDown,
  ThumbsUp,
  Ticket,
  Wrench,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import ContactSupportModal from '../../components/help/ContactSupportModal';
import AppShell from '../../components/shared/AppShell';
import { HELP_ARTICLES, HELP_CATEGORIES, HELP_FAQS } from '../../data/helpContent';
import { useAuth } from '../../hooks/useAuth';
import type {
  HelpCategoryId,
  SupportCategory,
  SupportDestination,
  UserRole,
} from '../../types/support';

const CATEGORY_ICONS: Record<string, typeof Compass> = {
  Compass,
  GraduationCap,
  BookOpen,
  Briefcase,
  Shield,
  Wrench,
  Lock,
  HelpCircle,
};

export default function HelpCenter() {
  const { user } = useAuth();
  const role = (user?.role ?? 'STUDENT') as UserRole;

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<HelpCategoryId | 'ALL'>('ALL');
  const [roleScope, setRoleScope] = useState<'MY_ROLE' | 'ALL_ROLES'>('MY_ROLE');
  const [faqCategory, setFaqCategory] = useState<HelpCategoryId | 'ALL'>('ALL');
  const [openFaqIds, setOpenFaqIds] = useState<Record<string, boolean>>({
    'faq-camera-not-working': true,
    'faq-access-examination': true,
  });
  const [faqVotes, setFaqVotes] = useState<Record<string, 'up' | 'down'>>(() => {
    try {
      return JSON.parse(localStorage.getItem('examguard_faq_votes') || '{}');
    } catch {
      return {};
    }
  });

  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [modalDestination, setModalDestination] =
    useState<SupportDestination>('EXAMGUARD_PLATFORM_SUPPORT');
  const [modalCategory, setModalCategory] = useState<SupportCategory | undefined>(undefined);
  const [modalSubject, setModalSubject] = useState('');

  function openSupportWith(
    destination: SupportDestination,
    category?: SupportCategory,
    subject = '',
  ) {
    setModalDestination(destination);
    setModalCategory(category);
    setModalSubject(subject);
    setSupportModalOpen(true);
  }

  function recordFaqVote(faqId: string, vote: 'up' | 'down') {
    setFaqVotes((prev) => {
      const next = { ...prev, [faqId]: vote };
      try {
        localStorage.setItem('examguard_faq_votes', JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  }

  const normalizedQuery = query.trim().toLowerCase();

  const visibleArticles = useMemo(() => {
    return HELP_ARTICLES.filter((article) => {
      if (roleScope === 'MY_ROLE' && !article.roles.includes(role)) {
        return false;
      }
      if (
        selectedCategory !== 'ALL' &&
        selectedCategory !== 'faqs' &&
        article.category !== selectedCategory
      ) {
        return false;
      }
      if (!normalizedQuery) return true;

      const haystack = [
        article.title,
        article.description,
        ...article.keywords,
        ...(article.steps ?? []),
        ...article.sections.flatMap((s) => [s.heading, ...s.paragraphs]),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(normalizedQuery);
    });
  }, [roleScope, role, selectedCategory, normalizedQuery]);

  const visibleFaqs = useMemo(() => {
    return HELP_FAQS.filter((faq) => {
      if (roleScope === 'MY_ROLE' && !faq.roles.includes(role)) {
        return false;
      }
      const activeCat =
        selectedCategory !== 'ALL' && selectedCategory !== 'faqs'
          ? selectedCategory
          : faqCategory;
      if (activeCat !== 'ALL' && faq.category !== activeCat) {
        return false;
      }
      if (!normalizedQuery) return true;

      const haystack = [faq.question, faq.answer, ...faq.keywords].join(' ').toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [roleScope, role, selectedCategory, faqCategory, normalizedQuery]);

  const featuredArticles = useMemo(
    () =>
      HELP_ARTICLES.filter(
        (a) => a.featured && (roleScope === 'ALL_ROLES' || a.roles.includes(role)),
      ).slice(0, 6),
    [roleScope, role],
  );

  const recentlyUpdatedArticles = useMemo(
    () =>
      HELP_ARTICLES.filter(
        (a) => a.recentlyUpdated && (roleScope === 'ALL_ROLES' || a.roles.includes(role)),
      ),
    [roleScope, role],
  );

  const isFiltering = Boolean(normalizedQuery) || selectedCategory !== 'ALL';

  return (
    <AppShell
      title="Help & Support Center"
      subtitle="Verified ExamGuard guides, troubleshooting runbooks, security documentation, and direct support routing."
    >
      <div className="help-page">
        {/* Hero Search Banner */}
        <section className="help-hero">
          <div className="help-hero-top">
            <div>
              <span className="help-eyebrow">EXAMGUARD KNOWLEDGE &amp; SUPPORT</span>
              <h2>How can we help you?</h2>
              <p>
                Search step-by-step guides tailored for your <strong>{role}</strong> workspace,
                troubleshoot camera or connection issues, or submit a tracked support ticket.
              </p>
            </div>
            <div className="help-hero-actions">
              <Link to="/help/tickets" className="help-btn help-btn-secondary">
                <Ticket size={16} />
                <span>My Support Requests</span>
              </Link>
              {role === 'ADMIN' && (
                <Link to="/admin/support" className="help-btn help-btn-secondary">
                  <Inbox size={16} />
                  <span>Admin Support Inbox</span>
                </Link>
              )}
              {role === 'COD' && (
                <Link to="/cod/academic-quality" className="help-btn help-btn-secondary">
                  <Inbox size={16} />
                  <span>Academic Quality Inbox</span>
                </Link>
              )}
              <button
                type="button"
                className="help-btn help-btn-primary"
                onClick={() => openSupportWith('EXAMGUARD_PLATFORM_SUPPORT')}
              >
                <MessageSquarePlus size={16} />
                <span>Contact Support</span>
              </button>
            </div>
          </div>

          <div className="help-search-bar">
            <Search size={19} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search articles and FAQs (e.g., camera not working, submit examination, assign units, results)..."
              aria-label="Search Help Center"
            />
            {query && (
              <button
                type="button"
                className="help-clear-search"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={16} />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="help-filter-row">
            <div className="help-segmented">
              <button
                type="button"
                className={roleScope === 'MY_ROLE' ? 'is-active' : ''}
                onClick={() => setRoleScope('MY_ROLE')}
              >
                Tailored for {role}
              </button>
              <button
                type="button"
                className={roleScope === 'ALL_ROLES' ? 'is-active' : ''}
                onClick={() => setRoleScope('ALL_ROLES')}
              >
                All Roles &amp; Guides
              </button>
            </div>

            <div className="help-quick-prompts">
              <span>Quick searches:</span>
              {[
                'Why is my camera not working?',
                'What happens if my internet disconnects?',
                'Why are my results unavailable?',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="help-pill-btn"
                  onClick={() => setQuery(sample)}
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 8 Help Categories */}
        <section className="help-section">
          <div className="help-section-head">
            <div>
              <h3>Browse by Category</h3>
              <p>Select a category to filter guides and FAQs.</p>
            </div>
            {selectedCategory !== 'ALL' && (
              <button
                type="button"
                className="help-btn help-btn-ghost"
                onClick={() => setSelectedCategory('ALL')}
              >
                Show all categories
              </button>
            )}
          </div>

          <div className="help-category-grid">
            {HELP_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.iconName] ?? Compass;
              const isSelected = selectedCategory === cat.id;
              const isRoleRelevant = cat.roles.includes(role);
              const count =
                cat.id === 'faqs'
                  ? HELP_FAQS.length
                  : HELP_ARTICLES.filter((a) => a.category === cat.id).length;

              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`help-category-card ${isSelected ? 'is-selected' : ''} ${
                    !isRoleRelevant && roleScope === 'MY_ROLE' ? 'is-muted' : ''
                  }`}
                  onClick={() => {
                    if (!isRoleRelevant && roleScope === 'MY_ROLE') {
                      setRoleScope('ALL_ROLES');
                    }
                    setSelectedCategory(isSelected ? 'ALL' : cat.id);
                  }}
                >
                  <div className="help-category-card-top">
                    <span className="help-category-icon">
                      <Icon size={20} />
                    </span>
                    <span className="help-count-badge">
                      {count} {cat.id === 'faqs' ? 'FAQs' : count === 1 ? 'guide' : 'guides'}
                    </span>
                  </div>
                  <h4>{cat.title}</h4>
                  <p>{cat.description}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Active Search / Category Filtered Results */}
        {isFiltering && (
          <section className="help-section help-results-box">
            <div className="help-section-head">
              <div>
                <h3>
                  {normalizedQuery
                    ? `Search results for "${query.trim()}"`
                    : `Category: ${
                        HELP_CATEGORIES.find((c) => c.id === selectedCategory)?.title ?? ''
                      }`}
                </h3>
                <p>
                  {visibleArticles.length} matching article{visibleArticles.length === 1 ? '' : 's'}{' '}
                  and {visibleFaqs.length} matching FAQ{visibleFaqs.length === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                className="help-btn help-btn-secondary"
                onClick={() => {
                  setQuery('');
                  setSelectedCategory('ALL');
                }}
              >
                <X size={15} />
                <span>Reset Search &amp; Filters</span>
              </button>
            </div>

            {visibleArticles.length === 0 && visibleFaqs.length === 0 ? (
              <div className="help-empty-card">
                <Search size={28} />
                <h4>No exact matches found</h4>
                <p>
                  Try simpler keywords (such as <strong>camera</strong>, <strong>submit</strong>,{' '}
                  <strong>results</strong>, or <strong>assign</strong>), switch to{' '}
                  <strong>All Roles &amp; Guides</strong>, or open a support ticket.
                </p>
                <div className="help-empty-suggestions">
                  {HELP_ARTICLES.slice(0, 3).map((sug) => (
                    <Link
                      key={sug.slug}
                      to={`/help/articles/${sug.slug}`}
                      className="help-pill-btn"
                    >
                      {sug.title}
                    </Link>
                  ))}
                </div>
                <button
                  type="button"
                  className="help-btn help-btn-primary"
                  onClick={() =>
                    openSupportWith('EXAMGUARD_PLATFORM_SUPPORT', undefined, query.trim())
                  }
                >
                  <LifeBuoy size={16} />
                  <span>Ask Support Directly</span>
                </button>
              </div>
            ) : (
              <>
                {visibleArticles.length > 0 && (
                  <div className="help-article-grid">
                    {visibleArticles.map((article) => (
                      <Link
                        key={article.slug}
                        to={`/help/articles/${article.slug}`}
                        className="help-article-card"
                      >
                        <div className="help-article-card-top">
                          <span className="help-category-pill">
                            {HELP_CATEGORIES.find((c) => c.id === article.category)?.title}
                          </span>
                          <small>Updated {article.lastUpdated}</small>
                        </div>
                        <h4>{article.title}</h4>
                        <p>{article.description}</p>
                        <span className="help-read-link">
                          Read guide <ArrowRight size={14} />
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* Frequently Accessed & Recently Updated Articles */}
        {!isFiltering && (
          <>
            <section className="help-section">
              <div className="help-section-head">
                <div>
                  <h3>Frequently Accessed Guides</h3>
                  <p>Essential workflows for your {role.toLowerCase()} workspace.</p>
                </div>
              </div>
              <div className="help-article-grid">
                {featuredArticles.map((article) => (
                  <Link
                    key={article.slug}
                    to={`/help/articles/${article.slug}`}
                    className="help-article-card"
                  >
                    <div className="help-article-card-top">
                      <span className="help-category-pill">
                        {HELP_CATEGORIES.find((c) => c.id === article.category)?.title}
                      </span>
                      <small>{article.roles.join(' · ')}</small>
                    </div>
                    <h4>{article.title}</h4>
                    <p>{article.description}</p>
                    <span className="help-read-link">
                      Open guide <ArrowRight size={14} />
                    </span>
                  </Link>
                ))}
              </div>
            </section>

            {recentlyUpdatedArticles.length > 0 && (
              <section className="help-section">
                <div className="help-section-head">
                  <div>
                    <h3>Recently Updated Articles</h3>
                    <p>Latest verified guidance across examination and administration workflows.</p>
                  </div>
                </div>
                <div className="help-updated-strip">
                  {recentlyUpdatedArticles.map((article) => (
                    <Link
                      key={article.slug}
                      to={`/help/articles/${article.slug}`}
                      className="help-updated-item"
                    >
                      <FileText size={17} />
                      <div>
                        <strong>{article.title}</strong>
                        <small>
                          <Clock size={12} /> Updated {article.lastUpdated}
                        </small>
                      </div>
                      <ArrowRight size={15} />
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* Expandable & Collapsible FAQs */}
        <section className="help-section" id="faqs">
          <div className="help-section-head">
            <div>
              <h3>Frequently Asked Questions</h3>
              <p>Expand any question for immediate answers, related guides, and support links.</p>
            </div>
            {selectedCategory === 'ALL' && (
              <div className="help-faq-filters">
                {(
                  [
                    ['ALL', 'All FAQs'],
                    ['student-guide', 'Students'],
                    ['lecturer-guide', 'Lecturers'],
                    ['cod-guide', 'COD'],
                    ['technical-support', 'Technical'],
                    ['security-privacy', 'Security'],
                  ] as Array<[HelpCategoryId | 'ALL', string]>
                ).map(([catKey, label]) => (
                  <button
                    key={catKey}
                    type="button"
                    className={`help-pill-btn ${faqCategory === catKey ? 'is-active' : ''}`}
                    onClick={() => setFaqCategory(catKey)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="help-faq-list">
            {visibleFaqs.map((faq) => {
              const expanded = Boolean(openFaqIds[faq.id]);
              const vote = faqVotes[faq.id];
              return (
                <div key={faq.id} className={`help-faq-item ${expanded ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="help-faq-trigger"
                    aria-expanded={expanded}
                    onClick={() =>
                      setOpenFaqIds((prev) => ({ ...prev, [faq.id]: !prev[faq.id] }))
                    }
                  >
                    <span>{faq.question}</span>
                    <ChevronDown size={18} className={expanded ? 'is-rotated' : ''} />
                  </button>

                  {expanded && (
                    <div className="help-faq-body">
                      <p>{faq.answer}</p>

                      {faq.relatedArticleSlugs.length > 0 && (
                        <div className="help-faq-related">
                          <span>Related articles:</span>
                          {faq.relatedArticleSlugs.map((slug) => {
                            const rel = HELP_ARTICLES.find((a) => a.slug === slug);
                            if (!rel) return null;
                            return (
                              <Link key={slug} to={`/help/articles/${slug}`}>
                                {rel.title}
                              </Link>
                            );
                          })}
                        </div>
                      )}

                      <div className="help-faq-footer">
                        <div className="help-helpful-controls">
                          <span>Was this helpful?</span>
                          <button
                            type="button"
                            className={`help-vote-btn ${vote === 'up' ? 'is-voted' : ''}`}
                            onClick={() => recordFaqVote(faq.id, 'up')}
                          >
                            <ThumbsUp size={14} />
                            <span>Yes</span>
                          </button>
                          <button
                            type="button"
                            className={`help-vote-btn ${vote === 'down' ? 'is-voted' : ''}`}
                            onClick={() => recordFaqVote(faq.id, 'down')}
                          >
                            <ThumbsDown size={14} />
                            <span>No</span>
                          </button>
                          {vote && <small>Thank you for your feedback.</small>}
                        </div>

                        <button
                          type="button"
                          className="help-link-btn"
                          onClick={() =>
                            openSupportWith(
                              faq.supportDestination ?? 'EXAMGUARD_PLATFORM_SUPPORT',
                              faq.supportCategory,
                              faq.question,
                            )
                          }
                        >
                          Still need help? Contact Support →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Technical Troubleshooting & Security/Privacy Quick Strips */}
        {!isFiltering && (
          <div className="help-dual-columns">
            <section className="help-panel-card">
              <div className="help-panel-card-head">
                <Wrench size={19} />
                <h3>Technical Troubleshooting</h3>
              </div>
              <p>Fast runbooks for hardware, browser, network, and submission issues.</p>
              <ul className="help-compact-links">
                {HELP_ARTICLES.filter((a) => a.category === 'technical-support').map((a) => (
                  <li key={a.slug}>
                    <Link to={`/help/articles/${a.slug}`}>
                      <span>{a.title}</span>
                      <ArrowRight size={14} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <section className="help-panel-card">
              <div className="help-panel-card-head">
                <Lock size={19} />
                <h3>Security &amp; Privacy</h3>
              </div>
              <p>Verified details on encryption, proctoring privacy, and access controls.</p>
              <ul className="help-compact-links">
                {HELP_ARTICLES.filter((a) => a.category === 'security-privacy').map((a) => (
                  <li key={a.slug}>
                    <Link to={`/help/articles/${a.slug}`}>
                      <span>{a.title}</span>
                      <ArrowRight size={14} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}

        {/* Separated Contact Support Entry Banner */}
        <section className="help-contact-banner">
          <div className="help-contact-banner-intro">
            <span className="help-eyebrow">DIRECT SUPPORT CHANNELS</span>
            <h3>Need personalized assistance or formal academic review?</h3>
            <p>
              ExamGuard separates technical platform troubleshooting from institutional academic
              governance so your request reaches the right team immediately.
            </p>
          </div>

          <div className="help-contact-channels">
            <div className="help-channel-card">
              <div className="help-channel-head">
                <Wrench size={20} />
                <div>
                  <h4>ExamGuard Platform Support</h4>
                  <small>Technical &amp; System Support</small>
                </div>
              </div>
              <p>
                Login or account access, webcam/microphone detection, examination interruptions,
                submission errors, and platform bugs.
              </p>
              <button
                type="button"
                className="help-btn help-btn-primary"
                onClick={() => openSupportWith('EXAMGUARD_PLATFORM_SUPPORT')}
              >
                Open Platform Support Ticket
              </button>
            </div>

            <div className="help-channel-card">
              <div className="help-channel-head">
                <GraduationCap size={20} />
                <div>
                  <h4>Academic Quality at MUST</h4>
                  <small>Academic Governance &amp; Fairness</small>
                </div>
              </div>
              <p>
                Marking disputes, examination fairness concerns, lecturer conduct reports,
                academic procedure complaints, and institutional feedback.
              </p>
              <button
                type="button"
                className="help-btn help-btn-secondary"
                onClick={() => openSupportWith('ACADEMIC_QUALITY_MUST')}
              >
                Submit Academic Quality Report
              </button>
            </div>
          </div>
        </section>
      </div>

      <ContactSupportModal
        open={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
        initialDestination={modalDestination}
        initialCategory={modalCategory}
        initialSubject={modalSubject}
      />
    </AppShell>
  );
}
""",
    "src/pages/help/HelpArticlePage.tsx": """
import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  MessageSquarePlus,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import ContactSupportModal from '../../components/help/ContactSupportModal';
import AppShell from '../../components/shared/AppShell';
import { HELP_ARTICLES, HELP_CATEGORIES } from '../../data/helpContent';

export default function HelpArticlePage() {
  const { slug } = useParams<{ slug: string }>();
  const article = HELP_ARTICLES.find((item) => item.slug === slug);
  const [helpfulVote, setHelpfulVote] = useState<'up' | 'down' | null>(null);
  const [supportModalOpen, setSupportModalOpen] = useState(false);

  if (!article) {
    return (
      <AppShell title="Article Not Found" subtitle="Help & Support Center">
        <div className="help-page">
          <div className="help-empty-card">
            <h3>We couldn’t find that help article</h3>
            <p>The link may have moved or the article identifier is invalid.</p>
            <Link to="/help" className="help-btn help-btn-primary">
              <ArrowLeft size={16} />
              <span>Return to Help Center</span>
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const categoryMeta = HELP_CATEGORIES.find((c) => c.id === article.category);
  const relatedArticles = article.relatedSlugs
    .map((relSlug) => HELP_ARTICLES.find((a) => a.slug === relSlug))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  return (
    <AppShell
      title={article.title}
      subtitle={`${categoryMeta?.title ?? 'Help Guide'} · Updated ${article.lastUpdated}`}
    >
      <div className="help-page">
        <div className="help-breadcrumb-bar">
          <Link to="/help" className="help-back-link">
            <ArrowLeft size={16} />
            <span>Back to Help &amp; Support Center</span>
          </Link>
          <button
            type="button"
            className="help-btn help-btn-primary"
            onClick={() => setSupportModalOpen(true)}
          >
            <MessageSquarePlus size={16} />
            <span>Contact Support</span>
          </button>
        </div>

        <article className="help-article-reader">
          <header className="help-article-reader-head">
            <div className="help-article-meta-row">
              <span className="help-category-pill">{categoryMeta?.title}</span>
              <span className="help-role-pill">
                Applicable roles: {article.roles.join(', ')}
              </span>
              <small>
                <Clock size={13} /> Last updated {article.lastUpdated}
              </small>
            </div>
            <h2>{article.title}</h2>
            <p className="help-article-lead">{article.description}</p>
          </header>

          {article.warnings && article.warnings.length > 0 && (
            <div className="help-warning-box" role="note">
              <AlertTriangle size={19} />
              <div>
                <strong>Important Notice</strong>
                {article.warnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {article.steps && article.steps.length > 0 && (
            <section className="help-article-steps">
              <h3>Step-by-Step Instructions</h3>
              <ol>
                {article.steps.map((step, idx) => (
                  <li key={idx}>
                    <span className="help-step-num">{idx + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {article.sections.map((section, idx) => (
            <section key={idx} className="help-article-body-section">
              <h3>{section.heading}</h3>
              {section.paragraphs.map((p, pIdx) => (
                <p key={pIdx}>{p}</p>
              ))}
              {section.bullets && (
                <ul>
                  {section.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <footer className="help-article-footer">
            <div className="help-helpful-controls">
              <span>Was this guide helpful?</span>
              <button
                type="button"
                className={`help-vote-btn ${helpfulVote === 'up' ? 'is-voted' : ''}`}
                onClick={() => setHelpfulVote('up')}
              >
                <ThumbsUp size={15} />
                <span>Yes</span>
              </button>
              <button
                type="button"
                className={`help-vote-btn ${helpfulVote === 'down' ? 'is-voted' : ''}`}
                onClick={() => setHelpfulVote('down')}
              >
                <ThumbsDown size={15} />
                <span>No</span>
              </button>
              {helpfulVote && <small>Feedback recorded. Thank you!</small>}
            </div>

            <button
              type="button"
              className="help-btn help-btn-secondary"
              onClick={() => setSupportModalOpen(true)}
            >
              <MessageSquarePlus size={15} />
              <span>Need further help? Open a Support Request</span>
            </button>
          </footer>
        </article>

        {relatedArticles.length > 0 && (
          <section className="help-section">
            <h3>Related Articles</h3>
            <div className="help-article-grid">
              {relatedArticles.map((rel) => (
                <Link
                  key={rel.slug}
                  to={`/help/articles/${rel.slug}`}
                  className="help-article-card"
                >
                  <span className="help-category-pill">
                    {HELP_CATEGORIES.find((c) => c.id === rel.category)?.title}
                  </span>
                  <h4>{rel.title}</h4>
                  <p>{rel.description}</p>
                  <span className="help-read-link">
                    Read article <ArrowRight size={14} />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      <ContactSupportModal
        open={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
        initialDestination={article.defaultSupportDestination ?? 'EXAMGUARD_PLATFORM_SUPPORT'}
        initialCategory={article.defaultSupportCategory}
        initialSubject={`Assistance regarding: ${article.title}`}
      />
    </AppShell>
  );
}
""",
    "src/pages/help/SupportTicketsPage.tsx": """
import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  MessageSquarePlus,
  RefreshCw,
  Ticket,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import ContactSupportModal from '../../components/help/ContactSupportModal';
import AppShell from '../../components/shared/AppShell';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_DESTINATION_META,
  SUPPORT_STATUS_LABELS,
  supportService,
} from '../../services/support';
import type { SupportTicket, SupportTicketStatus } from '../../types/support';

export default function SupportTicketsPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<SupportTicketStatus | 'ALL'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await supportService.listMyTickets();
      setTickets(rows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load your support requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const filtered =
    statusFilter === 'ALL'
      ? tickets
      : tickets.filter((ticket) => ticket.status === statusFilter);

  return (
    <AppShell
      title="My Support Requests"
      subtitle="Track your submitted ExamGuard Platform Support and Academic Quality at MUST tickets."
    >
      <div className="help-page">
        <div className="help-breadcrumb-bar">
          <Link to="/help" className="help-back-link">
            <ArrowLeft size={16} />
            <span>Back to Help &amp; Support Center</span>
          </Link>

          <div className="help-hero-actions">
            <button
              type="button"
              className="help-btn help-btn-secondary"
              onClick={() => void loadTickets()}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'help-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="help-btn help-btn-primary"
              onClick={() => setModalOpen(true)}
            >
              <MessageSquarePlus size={16} />
              <span>New Support Request</span>
            </button>
          </div>
        </div>

        <div className="help-status-tabs">
          {(['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const).map((st) => {
            const count =
              st === 'ALL'
                ? tickets.length
                : tickets.filter((t) => t.status === st).length;
            return (
              <button
                key={st}
                type="button"
                className={`help-pill-btn ${statusFilter === st ? 'is-active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st === 'ALL' ? 'All Requests' : SUPPORT_STATUS_LABELS[st]} ({count})
              </button>
            );
          })}
        </div>

        {error && (
          <div className="help-alert help-alert-error" role="alert">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="help-empty-card">Loading your support request history…</div>
        ) : filtered.length === 0 ? (
          <div className="help-empty-card">
            <Ticket size={28} />
            <h3>No support requests found</h3>
            <p>
              {tickets.length === 0
                ? 'You have not submitted any support or academic quality requests yet.'
                : 'No tickets match the selected status filter.'}
            </p>
            <button
              type="button"
              className="help-btn help-btn-primary"
              onClick={() => setModalOpen(true)}
            >
              <MessageSquarePlus size={16} />
              <span>Submit a Support Request</span>
            </button>
          </div>
        ) : (
          <div className="help-ticket-list">
            {filtered.map((ticket) => (
              <Link
                key={ticket.id}
                to={`/help/tickets/${ticket.id}`}
                className="help-ticket-row-card"
              >
                <div className="help-ticket-row-main">
                  <div className="help-ticket-badges">
                    <span className="help-ticket-ref">{ticket.referenceNumber}</span>
                    <span
                      className={`help-dest-badge dest-${ticket.destination.toLowerCase()}`}
                    >
                      {SUPPORT_DESTINATION_META[ticket.destination].label}
                    </span>
                    <span className="help-category-pill">
                      {SUPPORT_CATEGORY_LABELS[ticket.category]}
                    </span>
                  </div>
                  <h4>{ticket.subject}</h4>
                  <p>{ticket.description}</p>
                </div>

                <div className="help-ticket-row-side">
                  <span className={`help-status-badge status-${ticket.status.toLowerCase()}`}>
                    {SUPPORT_STATUS_LABELS[ticket.status]}
                  </span>
                  <small>Updated {new Date(ticket.updatedAt).toLocaleString()}</small>
                  <span className="help-read-link">
                    Open thread ({ticket._count?.messages ?? 1}) <ArrowRight size={14} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <ContactSupportModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={() => void loadTickets()}
      />
    </AppShell>
  );
}
""",
    "src/pages/help/SupportTicketDetailPage.tsx": """
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  Send,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_DESTINATION_META,
  SUPPORT_STATUS_LABELS,
  supportService,
} from '../../services/support';
import type { SupportTicket } from '../../types/support';

export default function SupportTicketDetailPage() {
  const { ticketId } = useParams<{ ticketId: string }>();
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [sending, setSending] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);

  const loadTicket = useCallback(async () => {
    if (!ticketId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await supportService.getTicket(ticketId);
      setTicket(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'This support ticket could not be found or you do not have permission to view it.',
      );
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    void loadTicket();
  }, [loadTicket]);

  async function handleSendReply(e: FormEvent) {
    e.preventDefault();
    if (!ticket || !replyBody.trim()) return;
    setSending(true);
    setError(null);
    setSentNotice(false);
    try {
      await supportService.addMessage(ticket.id, replyBody.trim());
      setReplyBody('');
      setSentNotice(true);
      await loadTicket();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send your reply.');
    } finally {
      setSending(false);
    }
  }

  return (
    <AppShell
      title={ticket ? `Ticket ${ticket.referenceNumber}` : 'Support Ticket'}
      subtitle={
        ticket
          ? SUPPORT_DESTINATION_META[ticket.destination].label
          : 'Support Request Conversation'
      }
    >
      <div className="help-page">
        <div className="help-breadcrumb-bar">
          <Link to="/help/tickets" className="help-back-link">
            <ArrowLeft size={16} />
            <span>Back to My Support Requests</span>
          </Link>
        </div>

        {loading ? (
          <div className="help-empty-card">Loading support ticket…</div>
        ) : error && !ticket ? (
          <div className="help-empty-card">
            <AlertCircle size={28} />
            <h3>Ticket Unavailable</h3>
            <p>{error}</p>
            <Link to="/help/tickets" className="help-btn help-btn-primary">
              Return to My Support Requests
            </Link>
          </div>
        ) : ticket ? (
          <div className="help-ticket-detail-card">
            <div className="help-ticket-detail-header">
              <div>
                <div className="help-ticket-badges">
                  <span className="help-ticket-ref">{ticket.referenceNumber}</span>
                  <span
                    className={`help-dest-badge dest-${ticket.destination.toLowerCase()}`}
                  >
                    {SUPPORT_DESTINATION_META[ticket.destination].label}
                  </span>
                  <span className="help-category-pill">
                    {SUPPORT_CATEGORY_LABELS[ticket.category]}
                  </span>
                </div>
                <h2>{ticket.subject}</h2>
              </div>

              <span className={`help-status-badge status-${ticket.status.toLowerCase()}`}>
                {SUPPORT_STATUS_LABELS[ticket.status]}
              </span>
            </div>

            <div className="help-requester-details-grid">
              <div>
                <span>Submitted By</span>
                <strong>
                  {ticket.requester?.fullName} ({ticket.requesterRole})
                </strong>
              </div>
              <div>
                <span>Examination / Unit Reference</span>
                <strong>{ticket.examReference || 'None provided'}</strong>
              </div>
              <div>
                <span>Created &amp; Last Updated</span>
                <strong>
                  <Clock size={13} /> {new Date(ticket.createdAt).toLocaleString()}
                </strong>
                <small>Updated {new Date(ticket.updatedAt).toLocaleString()}</small>
              </div>
            </div>

            {error && (
              <div className="help-alert help-alert-error" role="alert">
                <AlertCircle size={17} />
                <span>{error}</span>
              </div>
            )}

            {sentNotice && (
              <div className="help-alert help-alert-success" role="status">
                <CheckCircle2 size={17} />
                <span>Your message has been added to this ticket.</span>
              </div>
            )}

            <div className="help-thread-list">
              {(ticket.messages ?? []).map((msg) => (
                <article
                  key={msg.id}
                  className={`help-thread-msg ${msg.isStaffNote ? 'is-staff' : 'is-requester'}`}
                >
                  <div className="help-thread-msg-head">
                    <div>
                      <strong>{msg.sender?.fullName ?? 'User'}</strong>
                      <span className="help-role-pill">
                        {msg.isStaffNote ? `${msg.senderRole} · Support Team` : msg.senderRole}
                      </span>
                    </div>
                    <time>{new Date(msg.createdAt).toLocaleString()}</time>
                  </div>
                  <p>{msg.body}</p>
                </article>
              ))}
            </div>

            {ticket.status === 'CLOSED' && !ticket.canManage ? (
              <div className="help-closed-banner">
                <Lock size={16} />
                <span>
                  This ticket is closed. If you still need help, please open a new request from
                  the Help Center.
                </span>
              </div>
            ) : (
              <form onSubmit={handleSendReply} className="help-reply-form">
                <label className="help-field">
                  <span>Add a Follow-Up Message</span>
                  <textarea
                    rows={3}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Provide additional context or respond to the support team..."
                    required
                  />
                </label>
                <div className="help-reply-actions">
                  <button
                    type="submit"
                    className="help-btn help-btn-primary"
                    disabled={sending || !replyBody.trim()}
                  >
                    <Send size={15} />
                    <span>{sending ? 'Sending…' : 'Send Message'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
""",
    "src/pages/admin/SupportInbox.tsx": """
import SupportInboxWorkspace from '../../components/help/SupportInboxWorkspace';
import AppShell from '../../components/shared/AppShell';

export default function AdminSupportInbox() {
  return (
    <AppShell
      title="Institutional Support & Quality Inbox"
      subtitle="Manage ExamGuard Platform Support tickets and Academic Quality at MUST reports."
    >
      <SupportInboxWorkspace mode="ADMIN" />
    </AppShell>
  );
}
""",
    "src/pages/cod/AcademicQualityInbox.tsx": """
import SupportInboxWorkspace from '../../components/help/SupportInboxWorkspace';
import AppShell from '../../components/shared/AppShell';

export default function CodAcademicQualityInbox() {
  return (
    <AppShell
      title="Academic Quality at MUST — Departmental Inbox"
      subtitle="Review and respond to Academic Quality reports scoped to your authorized school/department."
    >
      <SupportInboxWorkspace mode="COD" />
    </AppShell>
  );
}
""",
    "src/styles/help-support.css": """
/* ExamGuard Help & Support Center — Theme-consistent styles */
.help-page {
  --hs-surface: rgba(255, 255, 255, 0.88);
  --hs-surface-alt: rgba(248, 250, 252, 0.92);
  --hs-border: rgba(15, 23, 42, 0.11);
  --hs-text: #0f172a;
  --hs-muted: #475569;
  --hs-accent: #2563eb;
  --hs-accent-soft: rgba(37, 99, 235, 0.1);
  --hs-quality: #7c3aed;
  --hs-quality-soft: rgba(124, 58, 237, 0.11);

  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  color: var(--hs-text);
}

[data-theme='dark'] .help-page,
.dark .help-page {
  --hs-surface: rgba(15, 23, 42, 0.78);
  --hs-surface-alt: rgba(30, 41, 59, 0.72);
  --hs-border: rgba(148, 163, 184, 0.18);
  --hs-text: #f1f5f9;
  --hs-muted: #94a3b8;
  --hs-accent: #3b82f6;
  --hs-accent-soft: rgba(59, 130, 246, 0.16);
  --hs-quality: #a78bfa;
  --hs-quality-soft: rgba(167, 139, 250, 0.16);
}

.help-eyebrow {
  display: inline-block;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--hs-accent);
  margin-bottom: 0.35rem;
}

.help-hero,
.help-section,
.help-panel-card,
.help-contact-banner,
.help-article-reader,
.help-ticket-detail-card,
.help-empty-card {
  background: var(--hs-surface);
  border: 1px solid var(--hs-border);
  border-radius: 16px;
  padding: 1.4rem;
  backdrop-filter: blur(10px);
}

.help-hero-top,
.help-section-head,
.help-breadcrumb-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.help-hero h2 {
  font-size: 1.65rem;
  font-weight: 700;
  margin: 0 0 0.35rem;
}

.help-hero p,
.help-section-head p {
  margin: 0;
  color: var(--hs-muted);
  max-width: 64ch;
}

.help-hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.help-search-bar {
  margin-top: 1.15rem;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.75rem 1rem;
  border-radius: 12px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
}

.help-search-bar input {
  flex: 1;
  border: none;
  background: transparent;
  color: var(--hs-text);
  font-size: 0.96rem;
  outline: none;
}

.help-clear-search {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  border: none;
  background: var(--hs-accent-soft);
  color: var(--hs-accent);
  padding: 0.3rem 0.65rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.help-filter-row {
  margin-top: 0.95rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.8rem;
}

.help-segmented {
  display: inline-flex;
  padding: 0.22rem;
  border-radius: 10px;
  background: var(--hs-surface-alt);
  border: 1px solid var(--hs-border);
}

.help-segmented button {
  border: none;
  background: transparent;
  color: var(--hs-muted);
  padding: 0.38rem 0.8rem;
  border-radius: 8px;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.16s ease;
}

.help-segmented button.is-active {
  background: var(--hs-accent);
  color: #ffffff;
}

.help-quick-prompts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.8rem;
  color: var(--hs-muted);
}

.help-pill-btn {
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
  color: var(--hs-text);
  padding: 0.34rem 0.72rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  text-decoration: none;
  transition: all 0.16s ease;
}

.help-pill-btn:hover,
.help-pill-btn.is-active {
  border-color: var(--hs-accent);
  background: var(--hs-accent-soft);
  color: var(--hs-accent);
}

.help-category-grid {
  margin-top: 1rem;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(235px, 1fr));
  gap: 0.95rem;
}

.help-category-card {
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 1.05rem;
  border-radius: 14px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
  color: var(--hs-text);
  cursor: pointer;
  transition: transform 0.16s ease, border-color 0.16s ease;
}

.help-category-card:hover,
.help-category-card.is-selected {
  transform: translateY(-2px);
  border-color: var(--hs-accent);
}

.help-category-card.is-muted {
  opacity: 0.68;
}

.help-category-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.help-category-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--hs-accent-soft);
  color: var(--hs-accent);
}

.help-count-badge,
.help-category-pill,
.help-role-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 600;
  background: var(--hs-accent-soft);
  color: var(--hs-accent);
}

.help-category-card h4 {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}

.help-category-card p {
  margin: 0;
  font-size: 0.84rem;
  color: var(--hs-muted);
  line-height: 1.45;
}

.help-article-grid {
  margin-top: 1rem;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 1rem;
}

.help-article-card {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 1.1rem;
  border-radius: 14px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
  color: var(--hs-text);
  text-decoration: none;
  transition: transform 0.16s ease, border-color 0.16s ease;
}

.help-article-card:hover {
  transform: translateY(-2px);
  border-color: var(--hs-accent);
}

.help-article-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.help-article-card-top small {
  color: var(--hs-muted);
  font-size: 0.75rem;
}

.help-article-card h4 {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 700;
  line-height: 1.35;
}

.help-article-card p {
  margin: 0;
  font-size: 0.86rem;
  color: var(--hs-muted);
  line-height: 1.45;
  flex: 1;
}

.help-read-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--hs-accent);
}

.help-updated-strip {
  margin-top: 0.95rem;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 0.75rem;
}

.help-updated-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border-radius: 12px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
  color: var(--hs-text);
  text-decoration: none;
}

.help-updated-item div {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.help-updated-item small {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--hs-muted);
  font-size: 0.76rem;
}

.help-faq-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.help-faq-list {
  margin-top: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.help-faq-item {
  border: 1px solid var(--hs-border);
  border-radius: 12px;
  background: var(--hs-surface-alt);
  overflow: hidden;
}

.help-faq-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.95rem 1.1rem;
  border: none;
  background: transparent;
  color: var(--hs-text);
  font-size: 0.96rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.help-faq-trigger svg {
  flex-shrink: 0;
  transition: transform 0.18s ease;
}

.help-faq-trigger svg.is-rotated {
  transform: rotate(180deg);
}

.help-faq-body {
  padding: 0 1.1rem 1.05rem;
  border-top: 1px solid var(--hs-border);
}

.help-faq-body p {
  margin: 0.85rem 0;
  color: var(--hs-muted);
  line-height: 1.55;
}

.help-faq-related {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.82rem;
  margin-bottom: 0.85rem;
}

.help-faq-related span {
  font-weight: 600;
}

.help-faq-related a {
  color: var(--hs-accent);
  text-decoration: underline;
}

.help-faq-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-top: 0.65rem;
  border-top: 1px dashed var(--hs-border);
}

.help-helpful-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.82rem;
  color: var(--hs-muted);
}

.help-vote-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface);
  color: var(--hs-text);
  font-size: 0.8rem;
  cursor: pointer;
}

.help-vote-btn.is-voted {
  border-color: var(--hs-accent);
  background: var(--hs-accent-soft);
  color: var(--hs-accent);
}

.help-link-btn {
  border: none;
  background: transparent;
  color: var(--hs-accent);
  font-size: 0.83rem;
  font-weight: 600;
  cursor: pointer;
}

.help-dual-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 1rem;
}

.help-panel-card-head {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  color: var(--hs-accent);
}

.help-panel-card-head h3 {
  margin: 0;
  color: var(--hs-text);
}

.help-panel-card > p {
  margin: 0.45rem 0 0.85rem;
  color: var(--hs-muted);
  font-size: 0.88rem;
}

.help-compact-links {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.help-compact-links a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.6rem 0.75rem;
  border-radius: 10px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
  color: var(--hs-text);
  font-size: 0.86rem;
  font-weight: 500;
  text-decoration: none;
}

.help-compact-links a:hover {
  border-color: var(--hs-accent);
}

.help-contact-channels {
  margin-top: 1.1rem;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 1rem;
}

.help-channel-card {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 1.15rem;
  border-radius: 14px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
}

.help-channel-head {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  color: var(--hs-accent);
}

.help-channel-head h4 {
  margin: 0;
  color: var(--hs-text);
}

.help-channel-head small {
  color: var(--hs-muted);
}

.help-channel-card p {
  margin: 0;
  color: var(--hs-muted);
  font-size: 0.88rem;
  line-height: 1.48;
  flex: 1;
}

/* Buttons */
.help-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.58rem 1rem;
  border-radius: 10px;
  font-size: 0.86rem;
  font-weight: 600;
  border: 1px solid transparent;
  cursor: pointer;
  text-decoration: none;
  transition: all 0.16s ease;
}

.help-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.help-btn-primary {
  background: var(--hs-accent);
  color: #ffffff;
}

.help-btn-secondary {
  background: var(--hs-surface-alt);
  border-color: var(--hs-border);
  color: var(--hs-text);
}

.help-btn-secondary:hover {
  border-color: var(--hs-accent);
}

.help-btn-ghost {
  background: transparent;
  border-color: var(--hs-border);
  color: var(--hs-muted);
}

/* Article reader */
.help-back-link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--hs-accent);
  font-weight: 600;
  font-size: 0.88rem;
  text-decoration: none;
}

.help-article-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin-bottom: 0.65rem;
}

.help-article-meta-row small {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--hs-muted);
}

.help-article-lead {
  color: var(--hs-muted);
  font-size: 1rem;
  line-height: 1.55;
}

.help-warning-box {
  margin: 1rem 0;
  display: flex;
  gap: 0.75rem;
  padding: 0.95rem 1.05rem;
  border-radius: 12px;
  border: 1px solid rgba(245, 158, 11, 0.38);
  background: rgba(245, 158, 11, 0.11);
}

.help-warning-box p {
  margin: 0.25rem 0 0;
  font-size: 0.88rem;
}

.help-article-steps ol {
  list-style: none;
  padding: 0;
  margin: 0.85rem 0 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.help-article-steps li {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.75rem 0.9rem;
  border-radius: 11px;
  background: var(--hs-surface-alt);
  border: 1px solid var(--hs-border);
  line-height: 1.5;
}

.help-step-num {
  width: 26px;
  height: 26px;
  border-radius: 999px;
  background: var(--hs-accent);
  color: #ffffff;
  font-size: 0.8rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.help-article-body-section {
  margin-top: 1.15rem;
}

.help-article-body-section p {
  color: var(--hs-muted);
  line-height: 1.6;
}

.help-article-footer {
  margin-top: 1.4rem;
  padding-top: 1rem;
  border-top: 1px solid var(--hs-border);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.8rem;
}

/* Modal */
.help-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(2, 6, 23, 0.65);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  overflow-y: auto;
}

.help-modal-panel {
  width: 100%;
  max-width: 720px;
  background: var(--hs-surface);
  color: var(--hs-text);
  border: 1px solid var(--hs-border);
  border-radius: 18px;
  padding: 1.4rem;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.32);
}

.help-modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

.help-modal-header h2 {
  margin: 0;
}

.help-icon-btn {
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
  color: var(--hs-text);
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.help-destination-selector {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.help-dest-card {
  text-align: left;
  padding: 0.9rem;
  border-radius: 12px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
  color: var(--hs-text);
  cursor: pointer;
}

.help-dest-card.is-selected {
  border-color: var(--hs-accent);
  box-shadow: 0 0 0 2px var(--hs-accent-soft);
}

.help-dest-card-head {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin-bottom: 0.45rem;
}

.help-dest-card-head small {
  display: block;
  color: var(--hs-muted);
}

.help-dest-icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--hs-accent-soft);
  color: var(--hs-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.help-dest-card p {
  margin: 0;
  font-size: 0.81rem;
  color: var(--hs-muted);
  line-height: 1.42;
}

.help-requester-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 0.65rem;
  padding: 0.75rem 0.9rem;
  border-radius: 11px;
  background: var(--hs-surface-alt);
  border: 1px solid var(--hs-border);
  margin-bottom: 1rem;
  font-size: 0.83rem;
}

.help-requester-strip span {
  display: block;
  color: var(--hs-muted);
  font-size: 0.73rem;
}

.help-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.8rem;
  margin-bottom: 0.8rem;
}

.help-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.84rem;
  font-weight: 600;
}

.help-field input,
.help-field select,
.help-field textarea {
  padding: 0.62rem 0.78rem;
  border-radius: 10px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
  color: var(--hs-text);
  font-size: 0.9rem;
  font-family: inherit;
}

.help-modal-actions,
.help-reply-actions {
  margin-top: 1rem;
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
}

.help-modal-success {
  text-align: center;
  padding: 1.2rem 0.5rem;
}

.help-success-badge {
  width: 52px;
  height: 52px;
  margin: 0 auto 0.75rem;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.16);
  color: #10b981;
  display: flex;
  align-items: center;
  justify-content: center;
}

.help-ref-box {
  margin: 1rem auto;
  max-width: 320px;
  padding: 0.75rem 1rem;
  border-radius: 12px;
  border: 1px dashed var(--hs-accent);
  background: var(--hs-accent-soft);
}

.help-ref-box span {
  display: block;
  font-size: 0.75rem;
  color: var(--hs-muted);
}

.help-ref-box strong {
  font-size: 1.15rem;
  letter-spacing: 0.04em;
}

.help-modal-success-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.65rem;
  margin-top: 1rem;
}

/* Tickets & Inbox */
.help-status-tabs,
.help-ticket-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.help-ticket-ref {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
  font-weight: 700;
  padding: 0.2rem 0.55rem;
  border-radius: 6px;
  background: var(--hs-surface-alt);
  border: 1px solid var(--hs-border);
}

.help-dest-badge {
  font-size: 0.74rem;
  font-weight: 700;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
}

.help-dest-badge.dest-examguard_platform_support {
  background: var(--hs-accent-soft);
  color: var(--hs-accent);
}

.help-dest-badge.dest-academic_quality_must {
  background: var(--hs-quality-soft);
  color: var(--hs-quality);
}

.help-status-badge {
  font-size: 0.74rem;
  font-weight: 700;
  padding: 0.22rem 0.65rem;
  border-radius: 999px;
  text-transform: uppercase;
}

.help-status-badge.status-open {
  background: rgba(59, 130, 246, 0.16);
  color: #3b82f6;
}

.help-status-badge.status-in_progress {
  background: rgba(245, 158, 11, 0.16);
  color: #d97706;
}

.help-status-badge.status-resolved {
  background: rgba(16, 185, 129, 0.16);
  color: #10b981;
}

.help-status-badge.status-closed {
  background: rgba(100, 116, 139, 0.18);
  color: #64748b;
}

.help-ticket-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.help-ticket-row-card {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.05rem 1.2rem;
  border-radius: 14px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface);
  color: var(--hs-text);
  text-decoration: none;
}

.help-ticket-row-card:hover {
  border-color: var(--hs-accent);
}

.help-ticket-row-main {
  flex: 1;
  min-width: 240px;
}

.help-ticket-row-main h4 {
  margin: 0.45rem 0 0.3rem;
}

.help-ticket-row-main p {
  margin: 0;
  color: var(--hs-muted);
  font-size: 0.86rem;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.help-ticket-row-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.4rem;
}

.help-ticket-row-side small {
  color: var(--hs-muted);
  font-size: 0.76rem;
}

/* Conversation thread */
.help-ticket-detail-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--hs-border);
}

.help-requester-details-grid {
  margin: 1rem 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 0.8rem;
  padding: 0.85rem;
  border-radius: 12px;
  background: var(--hs-surface-alt);
  border: 1px solid var(--hs-border);
}

.help-requester-details-grid span {
  display: block;
  font-size: 0.74rem;
  color: var(--hs-muted);
}

.help-requester-details-grid strong {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.88rem;
}

.help-requester-details-grid small {
  display: block;
  color: var(--hs-muted);
  font-size: 0.76rem;
}

.help-thread-list {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  margin: 1rem 0;
}

.help-thread-msg {
  padding: 0.95rem 1.05rem;
  border-radius: 12px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface-alt);
}

.help-thread-msg.is-staff {
  border-left: 3px solid var(--hs-accent);
}

.help-thread-msg-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
}

.help-thread-msg-head div {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.help-thread-msg-head time {
  font-size: 0.76rem;
  color: var(--hs-muted);
}

.help-thread-msg p {
  margin: 0;
  white-space: pre-wrap;
  line-height: 1.55;
}

/* Inbox split view */
.help-inbox-summary-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.help-stat-chip {
  padding: 0.55rem 0.95rem;
  border-radius: 12px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface);
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.help-stat-chip span {
  font-size: 0.8rem;
  color: var(--hs-muted);
}

.help-inbox-filters {
  display: grid;
  grid-template-columns: 2fr repeat(auto-fit, minmax(170px, 1fr));
  gap: 0.65rem;
}

.help-search-input-wrap {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.55rem 0.8rem;
  border-radius: 10px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface);
}

.help-search-input-wrap input {
  flex: 1;
  border: none;
  background: transparent;
  color: var(--hs-text);
  outline: none;
}

.help-inbox-filters select,
.help-status-controls select {
  padding: 0.55rem 0.75rem;
  border-radius: 10px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface);
  color: var(--hs-text);
  font-size: 0.86rem;
}

.help-inbox-layout {
  display: grid;
  grid-template-columns: minmax(290px, 360px) 1fr;
  gap: 1rem;
  align-items: start;
}

@media (max-width: 960px) {
  .help-inbox-layout {
    grid-template-columns: 1fr;
  }
}

.help-inbox-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  max-height: 72vh;
  overflow-y: auto;
}

.help-inbox-item {
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.9rem;
  border-radius: 12px;
  border: 1px solid var(--hs-border);
  background: var(--hs-surface);
  color: var(--hs-text);
  cursor: pointer;
}

.help-inbox-item.is-selected {
  border-color: var(--hs-accent);
  box-shadow: 0 0 0 2px var(--hs-accent-soft);
}

.help-inbox-item-top,
.help-inbox-item-foot,
.help-inbox-item-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  font-size: 0.78rem;
  color: var(--hs-muted);
}

.help-status-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.help-status-controls label {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.74rem;
  color: var(--hs-muted);
  font-weight: 600;
}

.help-alert {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.75rem 0.95rem;
  border-radius: 11px;
  font-size: 0.86rem;
}

.help-alert-error {
  border: 1px solid rgba(239, 68, 68, 0.35);
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
}

.help-alert-success {
  border: 1px solid rgba(16, 185, 129, 0.35);
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
}

.help-empty-card {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
  padding: 2rem 1.2rem;
}

.help-empty-suggestions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
  margin: 0.4rem 0;
}

.help-closed-banner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.85rem 1rem;
  border-radius: 11px;
  background: var(--hs-surface-alt);
  border: 1px solid var(--hs-border);
  color: var(--hs-muted);
  font-size: 0.86rem;
}

@keyframes help-spin-anim {
  to {
    transform: rotate(360deg);
  }
}

.help-spin {
  animation: help-spin-anim 0.9s linear infinite;
}
""",
}


def main() -> None:
    print("=== ExamGuard Help & Support Center Installer ===")
    assert_project_root()

    # 1. Non-destructive Git status check
    run_cmd(["git", "status", "-s"], ROOT, "Git working tree check", allow_fail=True)

    # 2. Patch Prisma schema & write backend files
    print("\n--- Step 2: Updating Prisma schema & Backend Support module ---")
    patch_prisma_schema()
    for rel_path, content in BACKEND_FILES.items():
        write_file(rel_path, content)
    patch_app_module()

    # 3. Write frontend files & patch router/navigation
    print("\n--- Step 3: Creating Frontend Help & Support Center & Wiring Routes ---")
    for rel_path, content in FRONTEND_FILES.items():
        write_file(rel_path, content)
    patch_main_tsx()
    patch_app_tsx()
    patch_app_shell()

    # 4. Prisma migration & client generation
    print("\n--- Step 4: Applying Additive Prisma Migration & Generating Client ---")
    run_cmd(
        ["npx", "prisma", "migrate", "dev", "--name", "add_help_support_tickets"],
        BACKEND,
        "Prisma migrate dev",
    )
    run_cmd(["npx", "prisma", "generate"], BACKEND, "Prisma generate")

    # 5. TypeScript checks & Production Builds
    print("\n--- Step 5: TypeScript Typechecks & Production Builds ---")
    run_cmd(["npx", "tsc", "--noEmit"], BACKEND, "Backend TypeScript check")
    run_cmd(["npm", "run", "build"], BACKEND, "Backend production build")
    run_cmd(["npx", "tsc", "--noEmit"], ROOT, "Frontend TypeScript check")
    run_cmd(["npm", "run", "build"], ROOT, "Frontend production build")

    print("\n=== DONE: ExamGuard Help & Support Center installed and verified! ===")


if __name__ == "__main__":
    main()
