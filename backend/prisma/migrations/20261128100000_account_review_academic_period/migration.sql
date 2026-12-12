-- Preserve the academic period as it existed when an administrator reviewed an account.
ALTER TABLE "AccountReview"
  ADD COLUMN "academicYearName" TEXT,
  ADD COLUMN "semesterName" TEXT,
  ADD COLUMN "semesterStartsAt" TIMESTAMP(3),
  ADD COLUMN "semesterEndsAt" TIMESTAMP(3);
