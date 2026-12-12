-- Ensure class leadership can be claimed only once per cohort.
-- A cohort is school + programme + year of study + academic year + semester.
-- Rejected or suspended applications do not retain a leadership reservation.
UPDATE "StudentProfile" AS student
SET "leadershipRole" = NULL
FROM "User" AS account
WHERE student."userId" = account."id"
  AND account."status" IN ('REJECTED', 'SUSPENDED')
  AND student."leadershipRole" IS NOT NULL;

-- Preserve the most recently updated assignment if older data already contains duplicates.
WITH ranked AS (
  SELECT student."id",
         ROW_NUMBER() OVER (
           PARTITION BY student."schoolId", student."programmeId", student."academicYear", student."semester", student."yearOfStudy", student."leadershipRole"
           ORDER BY CASE account."status" WHEN 'ACTIVE' THEN 0 WHEN 'PENDING' THEN 1 ELSE 2 END,
                    student."updatedAt" DESC, student."createdAt" DESC, student."id" DESC
         ) AS row_number
  FROM "StudentProfile" AS student
  JOIN "User" AS account ON account."id" = student."userId"
  WHERE student."leadershipRole" IS NOT NULL
)
UPDATE "StudentProfile" AS student
SET "leadershipRole" = NULL
FROM ranked
WHERE student."id" = ranked."id"
  AND ranked.row_number > 1;

-- PostgreSQL partial unique indexes enforce one of each role while allowing
-- ordinary students (leadershipRole IS NULL) to share the same cohort.
-- Prisma schema DSL cannot represent the WHERE predicate, so these indexes
-- intentionally live in this SQL migration rather than schema.prisma.
CREATE UNIQUE INDEX "StudentProfile_one_class_rep_per_cohort"
ON "StudentProfile" ("schoolId", "programmeId", "academicYear", "semester", "yearOfStudy")
WHERE "leadershipRole" = 'CLASS_REP';

CREATE UNIQUE INDEX "StudentProfile_one_class_rep_assistant_per_cohort"
ON "StudentProfile" ("schoolId", "programmeId", "academicYear", "semester", "yearOfStudy")
WHERE "leadershipRole" = 'CLASS_REP_ASSISTANT';
