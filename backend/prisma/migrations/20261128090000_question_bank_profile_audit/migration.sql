-- Lecturer-owned question bank, academic offering linkage, and account review history.
ALTER TABLE "Exam" ADD COLUMN "programmeUnitId" UUID;

CREATE TABLE "QuestionBankItem" (
  "id" UUID NOT NULL,
  "lecturerId" UUID NOT NULL,
  "programmeUnitId" UUID NOT NULL,
  "statement" TEXT NOT NULL,
  "type" "QuestionType" NOT NULL DEFAULT 'TEXT',
  "marks" DECIMAL(7,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "QuestionBankItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QuestionBankOption" (
  "id" UUID NOT NULL,
  "itemId" UUID NOT NULL,
  "text" TEXT NOT NULL,
  "isCorrect" BOOLEAN NOT NULL DEFAULT false,
  "position" INTEGER NOT NULL,
  CONSTRAINT "QuestionBankOption_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AccountReview" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "reviewerId" UUID NOT NULL,
  "status" "AccountStatus" NOT NULL,
  "reason" TEXT,
  "academicYear" INTEGER,
  "semester" INTEGER,
  "yearOfStudy" INTEGER,
  "schoolName" TEXT,
  "programmeName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AccountReview_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Exam_programmeUnitId_idx" ON "Exam"("programmeUnitId");
CREATE INDEX "QuestionBankItem_lecturerId_programmeUnitId_idx" ON "QuestionBankItem"("lecturerId", "programmeUnitId");
CREATE INDEX "QuestionBankItem_programmeUnitId_type_idx" ON "QuestionBankItem"("programmeUnitId", "type");
CREATE INDEX "QuestionBankOption_itemId_position_idx" ON "QuestionBankOption"("itemId", "position");
CREATE INDEX "AccountReview_userId_createdAt_idx" ON "AccountReview"("userId", "createdAt");
CREATE INDEX "AccountReview_reviewerId_createdAt_idx" ON "AccountReview"("reviewerId", "createdAt");

ALTER TABLE "Exam"
  ADD CONSTRAINT "Exam_programmeUnitId_fkey"
  FOREIGN KEY ("programmeUnitId") REFERENCES "ProgrammeUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuestionBankItem"
  ADD CONSTRAINT "QuestionBankItem_lecturerId_fkey"
  FOREIGN KEY ("lecturerId") REFERENCES "LecturerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "QuestionBankItem_programmeUnitId_fkey"
  FOREIGN KEY ("programmeUnitId") REFERENCES "ProgrammeUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestionBankOption"
  ADD CONSTRAINT "QuestionBankOption_itemId_fkey"
  FOREIGN KEY ("itemId") REFERENCES "QuestionBankItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AccountReview"
  ADD CONSTRAINT "AccountReview_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "AccountReview_reviewerId_fkey"
  FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
