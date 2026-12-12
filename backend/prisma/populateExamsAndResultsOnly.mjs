#!/usr/bin/env node
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const ROOT = process.cwd();
const backendDir = path.join(ROOT, "backend");
const localRequire = createRequire(path.join(backendDir, "package.json"));
const { PrismaClient } = localRequire("@prisma/client");
const prisma = new PrismaClient();

function deterministicFloat(seedStr) {
  const hash = crypto.createHash("sha256").update(seedStr).digest();
  return hash.readUInt32BE(0) / 0xffffffff;
}

async function main() {
  console.log("=== Step 1: Ensuring No CAT Titles & Confirming Active Semester Enrollments ===");

  const remainingCatTitled = await prisma.exam.findMany({
    where: { title: { contains: "CAT", mode: "insensitive" } },
    select: { id: true, title: true },
  });
  for (const ex of remainingCatTitled) {
    const cleanedTitle = ex.title
      .replace(/\bMain CAT\s*&\s*Theory Assessment\b/gi, "Main Theory & Practical Examination")
      .replace(/\bCAT\s*\d*\b/gi, "University Examination");
    await prisma.exam.update({
      where: { id: ex.id },
      data: { title: cleanedTitle },
    });
  }
  console.log(`[OK] Cleaned ${remainingCatTitled.length} CAT exam title(s).`);

  const updatedEnrs = await prisma.studentUnitEnrollment.updateMany({
    where: { status: "PENDING" },
    data: { status: "CONFIRMED", confirmedAt: new Date(Date.now() - 25 * 24 * 3600_000) },
  });
  await prisma.studentProfile.updateMany({
    where: { unitConfirmationCompletedAt: null },
    data: { unitConfirmationCompletedAt: new Date(Date.now() - 25 * 24 * 3600_000) },
  });
  const totalConfirmed = await prisma.studentUnitEnrollment.count({ where: { status: "CONFIRMED" } });
  console.log(`[OK] Confirmed enrollments active: ${totalConfirmed} (newly confirmed: ${updatedEnrs.count}).`);

  console.log("\n=== Step 2: Linking Unassigned Examinations to Lecturers ===");
  const allLecturers = await prisma.lecturerProfile.findMany({
    include: { user: true },
    orderBy: { createdAt: "asc" },
  });
  const unlinkedExams = await prisma.exam.findMany({
    where: { assignments: { none: {} } },
    select: { id: true, createdById: true },
  });
  let linkedCount = 0;
  for (let i = 0; i < unlinkedExams.length; i++) {
    const ex = unlinkedExams[i];
    const lec =
      allLecturers.find((l) => l.userId === ex.createdById) ||
      allLecturers[i % allLecturers.length];
    if (lec) {
      await prisma.exam
        .update({
          where: { id: ex.id },
          data: {
            assignments: {
              create: [{ lecturerId: lec.id, isLead: true }],
            },
          },
        })
        .catch(() => {});
      linkedCount++;
    }
  }
  console.log(`[OK] Linked ${linkedCount} unlinked examination(s) to lecturers.`);

  console.log("\n=== Step 3: Populating Completed University Examinations, Marking Center Grades & Student Results ===");

  // Clean up any partial runs of Paper I / Paper II if script is re-run
  const existingPapers = await prisma.exam.findMany({
    where: {
      OR: [
        { title: { contains: "Main End-of-Semester Examination (Paper I)" } },
        { title: { contains: "End-of-Semester Applied & Systems Examination (Paper II)" } },
      ],
    },
    select: { id: true },
  });
  if (existingPapers.length > 0) {
    const oldIds = existingPapers.map((e) => e.id);
    await prisma.studentAnswer.deleteMany({ where: { attempt: { examId: { in: oldIds } } } });
    await prisma.examAttempt.deleteMany({ where: { examId: { in: oldIds } } });
    await prisma.exam.deleteMany({ where: { id: { in: oldIds } } });
  }

  const allocations = await prisma.programmeUnitLecturer.findMany({
    include: {
      lecturer: { include: { user: true } },
      programmeUnit: {
        include: {
          unit: true,
          programme: true,
          semester: true,
        },
      },
    },
  });

  const now = new Date();
  let totalExamsCreated = 0;
  let totalAttemptsGraded = 0;

  for (const alloc of allocations) {
    const offering = alloc.programmeUnit;
    const lecturer = alloc.lecturer;

    const confirmedEnrollments = await prisma.studentUnitEnrollment.findMany({
      where: {
        programmeUnitId: offering.id,
        status: "CONFIRMED",
      },
      include: {
        student: { include: { user: true } },
      },
    });

    if (confirmedEnrollments.length === 0) continue;

    const bankItems = await prisma.questionBankItem.findMany({
      where: {
        lecturerId: lecturer.id,
        programmeUnitId: offering.id,
      },
      include: { options: { orderBy: { position: "asc" } } },
      orderBy: { createdAt: "asc" },
    });

    if (bankItems.length < 25) continue;

    const examConfigs = [
      {
        title: `${offering.unit.code}: Main End-of-Semester Examination (Paper I)`,
        instructions: `UNIVERSITY EXAMINATION — ${offering.unit.code}: ${offering.unit.name}. Answer ALL questions in Section A (Objective) and Section B (Structured Analytical Essay).`,
        daysAgo: 14,
        durationMinutes: 120,
        sliceStart: 0,
        sliceCount: 12,
      },
      {
        title: `${offering.unit.code}: End-of-Semester Applied & Systems Examination (Paper II)`,
        instructions: `UNIVERSITY EXAMINATION — ${offering.unit.code}: ${offering.unit.name}. Supervised closed-book examination testing applied problem solving and system architecture.`,
        daysAgo: 5,
        durationMinutes: 120,
        sliceStart: 14,
        sliceCount: 12,
      },
    ];

    for (const cfg of examConfigs) {
      const selectedBank = bankItems.slice(cfg.sliceStart, cfg.sliceStart + cfg.sliceCount);
      const startsAt = new Date(now.getTime() - cfg.daysAgo * 24 * 3600_000);
      const endsAt = new Date(startsAt.getTime() + cfg.durationMinutes * 60_000);
      const releasedAt = new Date(startsAt.getTime() - 3 * 3600_000);
      const markedTimestamp = new Date(endsAt.getTime() + 24 * 3600_000);

      const exam = await prisma.exam.create({
        data: {
          institutionId: offering.programme.institutionId,
          unitId: offering.unitId,
          programmeUnitId: offering.id,
          createdById: lecturer.userId,
          title: cfg.title,
          instructions: cfg.instructions,
          durationMinutes: cfg.durationMinutes,
          startsAt,
          endsAt,
          releasedAt,
          status: "COMPLETED",
          programmes: {
            create: [{ programmeId: offering.programmeId }],
          },
          assignments: {
            create: [{ lecturerId: lecturer.id, isLead: true }],
          },
          questions: {
            create: selectedBank.map((bq, idx) => ({
              statement: bq.statement,
              isEncrypted: false,
              type: bq.type,
              marks: bq.marks,
              position: idx + 1,
              options: bq.options.length
                ? {
                    create: bq.options.map((opt, oIdx) => ({
                      text: opt.text,
                      isCorrect: opt.isCorrect,
                      position: oIdx + 1,
                    })),
                  }
                : undefined,
            })),
          },
        },
        include: {
          questions: {
            orderBy: { position: "asc" },
            include: { options: { orderBy: { position: "asc" } } },
          },
        },
      });
      totalExamsCreated++;

      for (const enr of confirmedEnrollments) {
        const student = enr.student;
        const ability = 0.58 + deterministicFloat(`${student.id}:${exam.id}:ability`) * 0.36;
        const offsetMin = Math.floor(deterministicFloat(`${student.id}:${exam.id}:offset`) * 10);
        const durationUsed = Math.max(
          45,
          Math.floor(cfg.durationMinutes * (0.68 + deterministicFloat(`${student.id}:${exam.id}:dur`) * 0.28)),
        );
        const attemptStart = new Date(startsAt.getTime() + offsetMin * 60_000);
        const attemptSubmit = new Date(Math.min(endsAt.getTime(), attemptStart.getTime() + durationUsed * 60_000));

        let totalAwarded = 0;
        const answerPayloads = [];

        for (const q of exam.questions) {
          const qRoll = deterministicFloat(`${student.id}:${q.id}`);
          const maxQMarks = Number(q.marks);

          if (q.type === "SINGLE_CHOICE") {
            const correctOpt = q.options.find((o) => o.isCorrect) || q.options[0];
            const wrongOpts = q.options.filter((o) => !o.isCorrect);
            const gotRight = qRoll <= ability;
            const chosen =
              gotRight || !wrongOpts.length
                ? correctOpt
                : wrongOpts[Math.floor(qRoll * 100) % wrongOpts.length];
            const awarded = chosen.id === correctOpt.id ? maxQMarks : 0;
            totalAwarded += awarded;

            answerPayloads.push({
              questionId: q.id,
              answerText: null,
              selectedOptionIds: [chosen.id],
              awardedMarks: awarded,
              feedback: null,
            });
          } else if (q.type === "MULTIPLE_CHOICE") {
            const correctOpts = q.options.filter((o) => o.isCorrect);
            const wrongOpts = q.options.filter((o) => !o.isCorrect);
            if (qRoll <= ability * 0.86) {
              totalAwarded += maxQMarks;
              answerPayloads.push({
                questionId: q.id,
                answerText: null,
                selectedOptionIds: correctOpts.map((o) => o.id),
                awardedMarks: maxQMarks,
                feedback: null,
              });
            } else if (correctOpts.length > 1) {
              const halfMarks = Number((maxQMarks * 0.5).toFixed(2));
              totalAwarded += halfMarks;
              answerPayloads.push({
                questionId: q.id,
                answerText: null,
                selectedOptionIds: [correctOpts[0].id],
                awardedMarks: halfMarks,
                feedback: null,
              });
            } else {
              const fallbackOpt = wrongOpts[0] || correctOpts[0];
              const awarded = fallbackOpt.isCorrect ? maxQMarks : 0;
              totalAwarded += awarded;
              answerPayloads.push({
                questionId: q.id,
                answerText: null,
                selectedOptionIds: [fallbackOpt.id],
                awardedMarks: awarded,
                feedback: null,
              });
            }
          } else {
            const ratio = Math.min(1, Math.max(0.52, ability + (qRoll - 0.5) * 0.24));
            const awarded = Number((Math.round(maxQMarks * ratio * 2) / 2).toFixed(2));
            totalAwarded += awarded;

            const sampleResponses = [
              `In ${offering.unit.name}, this architecture enforces deterministic state validation, structured verification, and fault isolation across subsystem boundaries while balancing throughput against strict consistency guarantees.`,
              `To address this operational failure mode, we isolate the affected component, verify boundary preconditions, apply cryptographic/structural validation controls, and validate recovery metrics against SLA targets.`,
              `Evaluating both engineering designs, a decoupled modular architecture improves auditability and fault containment under peak load, whereas tightly coupled state introduces cascading failure risks.`,
            ];
            const feedbackNotes =
              awarded >= maxQMarks * 0.85
                ? "Excellent, rigorous examination answer demonstrating thorough mastery of the unit concepts."
                : awarded >= maxQMarks * 0.65
                  ? "Well-reasoned response covering core principles; expand on quantitative trade-offs for full marks."
                  : "Satisfactory foundational explanation; include deeper architectural justification and edge-case handling.";

            answerPayloads.push({
              questionId: q.id,
              answerText: sampleResponses[(q.position + Math.floor(qRoll * 10)) % sampleResponses.length],
              selectedOptionIds: [],
              awardedMarks: awarded,
              feedback: feedbackNotes,
            });
          }
        }

        totalAwarded = Number(totalAwarded.toFixed(2));

        await prisma.examAttempt.create({
          data: {
            examId: exam.id,
            studentId: student.id,
            status: "SUBMITTED",
            questionOrder: exam.questions.map((q) => q.id),
            totalMarks: totalAwarded,
            startedAt: attemptStart,
            submittedAt: attemptSubmit,
            markedAt: markedTimestamp,
            markedById: lecturer.userId,
            answers: {
              create: answerPayloads,
            },
          },
        });
        totalAttemptsGraded++;
      }
    }
  }

  console.log(`[OK] Created ${totalExamsCreated} completed formal University Examinations.`);
  console.log(`[OK] Populated & graded ${totalAttemptsGraded} student examination attempts with itemized scores.`);

  // Also backfill any legacy COMPLETED exams that currently have 0 attempts
  const emptyCompletedExams = await prisma.exam.findMany({
    where: {
      status: "COMPLETED",
      attempts: { none: {} },
    },
    include: {
      unit: true,
      programmes: true,
      assignments: { include: { lecturer: true } },
      questions: { include: { options: true }, orderBy: { position: "asc" } },
    },
  });

  let legacyAttemptsAdded = 0;
  for (const ex of emptyCompletedExams) {
    const progIds = ex.programmes.map((p) => p.programmeId);
    if (!progIds.length || !ex.questions.length) continue;
    const students = await prisma.studentProfile.findMany({
      where: { programmeId: { in: progIds } },
      take: 6,
    });
    const markerUserId = ex.assignments[0]?.lecturer?.userId || ex.createdById;

    for (const st of students) {
      const ability = 0.6 + deterministicFloat(`${st.id}:${ex.id}:legacy`) * 0.32;
      let totalAwarded = 0;
      const ansList = [];
      for (const q of ex.questions) {
        const maxM = Number(q.marks);
        const roll = deterministicFloat(`${st.id}:${q.id}`);
        if (q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE") {
          const correctOpts = q.options.filter((o) => o.isCorrect);
          const gotRight = roll <= ability && correctOpts.length > 0;
          const awarded = gotRight ? maxM : 0;
          totalAwarded += awarded;
          ansList.push({
            questionId: q.id,
            answerText: null,
            selectedOptionIds: gotRight ? correctOpts.map((o) => o.id) : [],
            awardedMarks: awarded,
            feedback: null,
          });
        } else {
          const awarded = Number((Math.round(maxM * ability * 2) / 2).toFixed(2));
          totalAwarded += awarded;
          ansList.push({
            questionId: q.id,
            answerText: `Comprehensive examination analysis for ${ex.unit.name} addressing core principles and implementation trade-offs.`,
            selectedOptionIds: [],
            awardedMarks: awarded,
            feedback: "Well-structured examination response.",
          });
        }
      }
      await prisma.examAttempt
        .create({
          data: {
            examId: ex.id,
            studentId: st.id,
            status: "SUBMITTED",
            questionOrder: ex.questions.map((q) => q.id),
            totalMarks: Number(totalAwarded.toFixed(2)),
            startedAt: ex.startsAt,
            submittedAt: ex.endsAt,
            markedAt: new Date(ex.endsAt.getTime() + 12 * 3600_000),
            markedById: markerUserId,
            answers: { create: ansList },
          },
        })
        .catch(() => {});
      legacyAttemptsAdded++;
    }
  }
  if (legacyAttemptsAdded > 0) {
    console.log(`[OK] Backfilled ${legacyAttemptsAdded} graded attempts on legacy completed exams.`);
  }

  // Final Verification
  const [minBankCount, sampleMarking, sampleResults, remainingCats] = await Promise.all([
    prisma.questionBankItem.groupBy({
      by: ["lecturerId", "programmeUnitId"],
      _count: { id: true },
      orderBy: { _count: { id: "asc" } },
      take: 1,
    }),
    prisma.exam.findMany({
      where: { status: "COMPLETED" },
      include: {
        unit: true,
        assignments: { include: { lecturer: { include: { user: true } } } },
        _count: { select: { attempts: true } },
      },
      orderBy: { startsAt: "desc" },
      take: 8,
    }),
    prisma.examAttempt.findMany({
      where: { markedAt: { not: null } },
      include: {
        student: { include: { user: true } },
        exam: { include: { unit: true, questions: { select: { marks: true } } } },
      },
      orderBy: { markedAt: "desc" },
      take: 8,
    }),
    prisma.exam.count({
      where: { title: { contains: "CAT", mode: "insensitive" } },
    }),
  ]);

  console.log("\n=== Final Verification Summary ===");
  console.log(`Remaining CAT-titled exams in DB: ${remainingCats} (must be 0)`);
  console.log(`Minimum questions in any lecturer unit bank: ${minBankCount[0]?._count?.id ?? 0} (target >= 80)`);
  console.log("\nSample Marked Examinations in Lecturer Marking Centers:");
  for (const ex of sampleMarking) {
    const lecName = ex.assignments[0]?.lecturer?.user?.fullName || "Assigned Lecturer";
    console.log(`  - [${ex.unit.code}] ${ex.title} | Lecturer: ${lecName} | Marked Submissions: ${ex._count.attempts}`);
  }
  console.log("\nSample Student Published Examination Results:");
  for (const att of sampleResults) {
    const maxMarks = att.exam.questions.reduce((s, q) => s + Number(q.marks), 0);
    console.log(
      `  - ${att.student.user.fullName} (${att.student.registrationNumber}) | ${att.exam.title} -> ${att.totalMarks}/${maxMarks}`,
    );
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("[POPULATE EXAMS ERROR]", err);
  process.exit(1);
});
