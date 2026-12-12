-- AlterTable: Add AES-256-GCM encrypted payload columns to ExamQuestion
ALTER TABLE "ExamQuestion"
  ADD COLUMN IF NOT EXISTS "encryptedPayload" TEXT,
  ADD COLUMN IF NOT EXISTS "payloadIv" TEXT,
  ADD COLUMN IF NOT EXISTS "isEncrypted" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable: Isolated encrypted answer keys and marking schemes
CREATE TABLE IF NOT EXISTS "QuestionAnswerSecret" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "questionId" UUID NOT NULL,
  "encryptedSecretPayload" TEXT NOT NULL,
  "secretIv" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "QuestionAnswerSecret_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "QuestionAnswerSecret_questionId_key"
  ON "QuestionAnswerSecret"("questionId");

ALTER TABLE "QuestionAnswerSecret"
  DROP CONSTRAINT IF EXISTS "QuestionAnswerSecret_questionId_fkey";

ALTER TABLE "QuestionAnswerSecret"
  ADD CONSTRAINT "QuestionAnswerSecret_questionId_fkey"
  FOREIGN KEY ("questionId") REFERENCES "ExamQuestion"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: Monotonic sequence state for HMAC-SHA256 replay defense
CREATE TABLE IF NOT EXISTS "ExamAttemptSecurityState" (
  "attemptId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "examId" UUID NOT NULL,
  "lastSequence" INTEGER NOT NULL DEFAULT 0,
  "keyReleasedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ExamAttemptSecurityState_pkey" PRIMARY KEY ("attemptId")
);

CREATE INDEX IF NOT EXISTS "ExamAttemptSecurityState_examId_studentId_idx"
  ON "ExamAttemptSecurityState"("examId", "studentId");

-- Defense-in-depth PostgreSQL Row-Level Security on QuestionAnswerSecret
ALTER TABLE "QuestionAnswerSecret" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "examguard_backend_answer_secret_policy" ON "QuestionAnswerSecret";
CREATE POLICY "examguard_backend_answer_secret_policy"
  ON "QuestionAnswerSecret"
  FOR ALL
  USING (current_user = 'examguard' OR current_user = 'examguard_grading_role')
  WITH CHECK (current_user = 'examguard' OR current_user = 'examguard_grading_role');
