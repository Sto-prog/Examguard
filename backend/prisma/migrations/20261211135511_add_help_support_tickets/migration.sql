-- CreateEnum
CREATE TYPE "SupportDestination" AS ENUM ('EXAMGUARD_PLATFORM_SUPPORT', 'ACADEMIC_QUALITY_MUST');

-- CreateEnum
CREATE TYPE "SupportCategory" AS ENUM ('LOGIN_ACCOUNT_ACCESS', 'CAMERA_MICROPHONE', 'EXAM_INTERRUPTION', 'SUBMISSION_FAILURE', 'PLATFORM_BUG', 'TECHNICAL_ASSISTANCE', 'EXAM_FAIRNESS', 'LECTURER_CONDUCT', 'MARKING_DISPUTE', 'ACADEMIC_PROCEDURE', 'EXAM_ADMINISTRATION', 'ACADEMIC_FEEDBACK');

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SupportTicketPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" UUID NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "SupportCategory" NOT NULL,
    "destination" "SupportDestination" NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "SupportTicketPriority" NOT NULL DEFAULT 'NORMAL',
    "examReference" TEXT,
    "requesterId" UUID NOT NULL,
    "requesterRole" "Role" NOT NULL,
    "institutionId" UUID,
    "schoolName" TEXT,
    "assignedToId" UUID,
    "resolvedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportTicketMessage" (
    "id" UUID NOT NULL,
    "ticketId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "senderRole" "Role" NOT NULL,
    "isStaffNote" BOOLEAN NOT NULL DEFAULT false,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportTicketMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SupportTicket_referenceNumber_key" ON "SupportTicket"("referenceNumber");

-- CreateIndex
CREATE INDEX "SupportTicket_requesterId_createdAt_idx" ON "SupportTicket"("requesterId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportTicket_destination_status_createdAt_idx" ON "SupportTicket"("destination", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SupportTicket_institutionId_destination_status_idx" ON "SupportTicket"("institutionId", "destination", "status");

-- CreateIndex
CREATE INDEX "SupportTicket_schoolName_destination_status_idx" ON "SupportTicket"("schoolName", "destination", "status");

-- CreateIndex
CREATE INDEX "SupportTicketMessage_ticketId_createdAt_idx" ON "SupportTicketMessage"("ticketId", "createdAt");

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicketMessage" ADD CONSTRAINT "SupportTicketMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicketMessage" ADD CONSTRAINT "SupportTicketMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
