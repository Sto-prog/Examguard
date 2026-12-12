-- Add the Coordinator of Department role and rejected-account state.
ALTER TYPE "Role" ADD VALUE 'COD';
ALTER TYPE "AccountStatus" ADD VALUE 'REJECTED';

CREATE TYPE "StudentLeadershipRole" AS ENUM ('CLASS_REP', 'CLASS_REP_ASSISTANT');

ALTER TABLE "User"
  ADD COLUMN "phoneNumber" TEXT,
  ADD COLUMN "rejectionReason" TEXT;

ALTER TABLE "StudentProfile"
  ADD COLUMN "academicYear" INTEGER NOT NULL DEFAULT 2026,
  ADD COLUMN "semester" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "leadershipRole" "StudentLeadershipRole";

ALTER TABLE "LecturerProfile"
  ADD COLUMN "schoolId" UUID;

CREATE TABLE "CODProfile" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "staffNumber" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CODProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProgrammeUnitLecturer" (
  "id" UUID NOT NULL,
  "programmeUnitId" UUID NOT NULL,
  "lecturerId" UUID NOT NULL,
  "assignedByCodId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProgrammeUnitLecturer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CODProfile_userId_key" ON "CODProfile"("userId");
CREATE UNIQUE INDEX "CODProfile_staffNumber_key" ON "CODProfile"("staffNumber");
CREATE INDEX "CODProfile_schoolId_idx" ON "CODProfile"("schoolId");
CREATE UNIQUE INDEX "ProgrammeUnitLecturer_programmeUnitId_key" ON "ProgrammeUnitLecturer"("programmeUnitId");
CREATE INDEX "ProgrammeUnitLecturer_lecturerId_idx" ON "ProgrammeUnitLecturer"("lecturerId");
CREATE INDEX "ProgrammeUnitLecturer_assignedByCodId_idx" ON "ProgrammeUnitLecturer"("assignedByCodId");
CREATE INDEX "LecturerProfile_schoolId_idx" ON "LecturerProfile"("schoolId");

ALTER TABLE "LecturerProfile"
  ADD CONSTRAINT "LecturerProfile_schoolId_fkey"
  FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CODProfile"
  ADD CONSTRAINT "CODProfile_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CODProfile_schoolId_fkey"
  FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProgrammeUnitLecturer"
  ADD CONSTRAINT "ProgrammeUnitLecturer_programmeUnitId_fkey"
  FOREIGN KEY ("programmeUnitId") REFERENCES "ProgrammeUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ProgrammeUnitLecturer_lecturerId_fkey"
  FOREIGN KEY ("lecturerId") REFERENCES "LecturerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProgrammeUnitLecturer_assignedByCodId_fkey"
  FOREIGN KEY ("assignedByCodId") REFERENCES "CODProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
