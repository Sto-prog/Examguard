#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const ROOT = process.cwd();

function locateSchema() {
  const candidates = [
    path.join(ROOT, "backend", "prisma", "schema.prisma"),
    path.join(ROOT, "prisma", "schema.prisma"),
  ];
  const schemaPath = candidates.find((p) => fs.existsSync(p));
  if (!schemaPath) throw new Error("Could not find prisma/schema.prisma");
  return schemaPath;
}

function parseSchema(schemaContent) {
  const enums = {};
  const enumRegex = /enum\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  let eMatch;
  while ((eMatch = enumRegex.exec(schemaContent)) !== null) {
    enums[eMatch[1]] = eMatch[2]
      .split("\n")
      .map((l) => l.trim().split(/\s+/)[0])
      .filter((v) => v && !v.startsWith("//"));
  }

  const models = {};
  const modelRegex = /model\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  let match;
  while ((match = modelRegex.exec(schemaContent)) !== null) {
    const [, mName, mBody] = match;
    const fields = {};
    const relations = [];
    for (const rawLine of mBody.split("\n")) {
      const line = rawLine.trim();
      if (!line || line.startsWith("//") || line.startsWith("@@")) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const [fieldName, fieldTypeRaw] = parts;
      const isOptional = fieldTypeRaw.endsWith("?");
      const isList = fieldTypeRaw.endsWith("[]");
      const baseType = fieldTypeRaw.replace("?", "").replace("[]", "");
      const hasDefault = /@default\(/.test(line);
      const isId = /@id\b/.test(line);
      const relMatch = line.match(/@relation\([^)]*fields:\s*\[([^\]]+)\]/);
      fields[fieldName] = {
        fieldName,
        baseType,
        isOptional,
        isList,
        hasDefault,
        isId,
        isRelation: false,
        raw: line,
      };
      if (relMatch) {
        relations.push({
          relationField: fieldName,
          targetModel: baseType,
          fkFields: relMatch[1].split(",").map((s) => s.trim()),
        });
      }
    }
    models[mName] = { name: mName, fields, relations };
  }

  for (const model of Object.values(models)) {
    for (const field of Object.values(model.fields)) {
      if (models[field.baseType]) field.isRelation = true;
    }
  }
  return { models, enums };
}

function scalarField(model, candidates) {
  if (!model) return null;
  return candidates.find((f) => model.fields[f] && !model.fields[f].isRelation) || null;
}

/**
 * Computes academic progression from User.createdAt:
 * - Every 6 months elapsed = 1 semester (Sem 1 -> Sem 2 -> next Year Sem 1)
 * - Capped at Year 4, Semester 2 (8 semesters total)
 */
function computeProgressionFromCreatedAt(createdAt, now = new Date()) {
  const start = createdAt ? new Date(createdAt) : now;
  if (Number.isNaN(start.getTime())) {
    return { yearOfStudy: 1, semesterNumber: 1, elapsedMonths: 0 };
  }
  let elapsedMonths =
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) {
    elapsedMonths -= 1;
  }
  elapsedMonths = Math.max(0, elapsedMonths);

  const totalSemestersElapsed = Math.min(7, Math.floor(elapsedMonths / 6));
  const yearOfStudy = Math.min(4, Math.floor(totalSemestersElapsed / 2) + 1);
  const semesterNumber = (totalSemestersElapsed % 2) + 1;

  return { yearOfStudy, semesterNumber, elapsedMonths };
}

async function removeCohortUniqueConstraint(schemaPath, backendDir) {
  let schemaContent = fs.readFileSync(schemaPath, "utf-8");
  const spBlockRegex = /(model\s+StudentProfile\s*\{[\s\S]*?\n\})/;
  const match = schemaContent.match(spBlockRegex);
  if (!match) return false;

  const originalBlock = match[1];
  const updatedBlock = originalBlock.replace(
    /^\s*@@unique\(\[[^\]]*programmeId[^\]]*yearOfStudy[^\]]*\]\).*$/gm,
    (line) => `  // Removed cohort unique constraint so multiple students can share a year/semester:\n  // ${line.trim()}`
  );

  if (updatedBlock !== originalBlock) {
    fs.writeFileSync(`${schemaPath}.bak`, schemaContent);
    schemaContent = schemaContent.replace(originalBlock, updatedBlock);
    fs.writeFileSync(schemaPath, schemaContent);
    console.log("[SCHEMA] Removed cohort @@unique constraint from StudentProfile in schema.prisma (backup saved to schema.prisma.bak).");
    try {
      execSync("npx prisma generate", { cwd: backendDir, stdio: "inherit" });
    } catch (e) {
      console.warn("[WARN] npx prisma generate exited with warning:", e.message);
    }
    return true;
  }
  return false;
}

async function dropCohortUniqueIndexInDb(prisma) {
  try {
    const indexes = await prisma.$queryRawUnsafe(`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE tablename = 'StudentProfile'
        AND indexdef ILIKE '%UNIQUE%'
        AND indexdef ILIKE '%programmeId%'
        AND indexdef ILIKE '%yearOfStudy%';
    `);
    for (const idx of indexes) {
      await prisma.$executeRawUnsafe(`DROP INDEX IF EXISTS "${idx.indexname}";`);
      console.log(`[DB] Dropped blocking unique index "${idx.indexname}" on StudentProfile.`);
    }
  } catch (err) {
    console.warn("[WARN] Could not inspect/drop Postgres index directly:", err.message);
  }
}

async function ensureTwoSemesters(prisma, models) {
  const semModel = models.Semester;
  if (!semModel) return { sem1Id: null, sem2Id: null, semesterIdToNum: new Map() };

  const getRepo = (m) => prisma[m.name.charAt(0).toLowerCase() + m.name.slice(1)];
  const semRepo = getRepo(semModel);
  const allSems = await semRepo.findMany();

  const semesterIdToNum = new Map();
  let sem1 = null;
  let sem2 = null;

  for (const s of allSems) {
    const explicitNum = s.number ?? s.semesterNumber ?? s.semNumber ?? s.term ?? s.order;
    const label = String(s.code || s.name || s.title || "");
    let num = Number(explicitNum);
    if (num !== 1 && num !== 2) {
      num = /2|two|second|\bII\b/i.test(label) ? 2 : 1;
    }
    semesterIdToNum.set(s.id, num);
    if (num === 1 && (!sem1 || s.isActive || s.isCurrent)) sem1 = s;
    if (num === 2 && (!sem2 || s.isActive || s.isCurrent)) sem2 = s;
  }

  const defaultInst = models.Institution ? await getRepo(models.Institution).findFirst() : null;
  let defaultAy = null;
  if (models.AcademicYear) {
    const ays = await getRepo(models.AcademicYear).findMany();
    defaultAy = ays.find((a) => a.isActive || a.isCurrent) || ays[0] || null;
  }

  const buildSemData = (num, template) => {
    const data = {};
    if (scalarField(semModel, ["name"])) data.name = `Semester ${num}`;
    if (scalarField(semModel, ["title"])) data.title = `Semester ${num}`;
    if (scalarField(semModel, ["code"])) data.code = `SEM-${num}`;
    for (const numCol of ["number", "semesterNumber", "semNumber", "term", "order"]) {
      if (scalarField(semModel, [numCol])) data[numCol] = num;
    }
    const ayFk = scalarField(semModel, ["academicYearId"]);
    if (ayFk) data[ayFk] = template?.[ayFk] || defaultAy?.id;
    const instFk = scalarField(semModel, ["institutionId"]);
    if (instFk) data[instFk] = template?.[instFk] || defaultInst?.id;
    if (scalarField(semModel, ["isActive"])) data.isActive = num === 1;
    if (scalarField(semModel, ["isCurrent"])) data.isCurrent = num === 1;
    if (scalarField(semModel, ["startDate"]) && !semModel.fields.startDate.isOptional) {
      data.startDate = num === 1 ? new Date("2025-09-01T00:00:00Z") : new Date("2026-01-15T00:00:00Z");
    }
    if (scalarField(semModel, ["endDate"]) && !semModel.fields.endDate.isOptional) {
      data.endDate = num === 1 ? new Date("2025-12-20T00:00:00Z") : new Date("2026-05-15T00:00:00Z");
    }
    return data;
  };

  if (!sem1) {
    sem1 = await semRepo.create({ data: buildSemData(1, sem2) });
    semesterIdToNum.set(sem1.id, 1);
    console.log(`[INIT] Created missing Semester 1 record (${sem1.id}).`);
  }
  if (!sem2) {
    sem2 = await semRepo.create({ data: buildSemData(2, sem1) });
    semesterIdToNum.set(sem2.id, 2);
    console.log(`[INIT] Created missing Semester 2 record (${sem2.id}).`);
  }

  return { sem1Id: sem1.id, sem2Id: sem2.id, semesterIdToNum };
}

async function main() {
  const schemaPath = locateSchema();
  const backendDir = path.dirname(path.dirname(schemaPath));

  await removeCohortUniqueConstraint(schemaPath, backendDir);

  const schemaContent = fs.readFileSync(schemaPath, "utf-8");
  const { models, enums } = parseSchema(schemaContent);

  const localRequire = createRequire(path.join(backendDir, "package.json"));
  const { PrismaClient } = localRequire("@prisma/client");
  const prisma = new PrismaClient();
  const getRepo = (m) => prisma[m.name.charAt(0).toLowerCase() + m.name.slice(1)];

  await dropCohortUniqueIndexInDb(prisma);

  const progUnitModel = models.ProgrammeUnit || models.ProgramUnit;
  const studentModel = models.StudentProfile || models.Student;
  const userModel = models.User;
  const enrollmentModel =
    models.StudentUnitEnrollment ||
    models.StudentUnit ||
    models.Enrollment;

  if (!progUnitModel || !studentModel || !enrollmentModel) {
    throw new Error("Required models (ProgrammeUnit, StudentProfile, StudentUnitEnrollment) not found.");
  }

  const { sem1Id, sem2Id, semesterIdToNum } = await ensureTwoSemesters(prisma, models);
  console.log(`[INFO] Semester IDs -> Semester 1: ${sem1Id} | Semester 2: ${sem2Id}`);

  // 1. Verify every ProgrammeUnit has an explicit semesterId (Sem 1 or Sem 2)
  const puRepo = getRepo(progUnitModel);
  const puSemFk = scalarField(progUnitModel, ["semesterId"]);
  if (puSemFk && sem1Id && sem2Id) {
    const nullSemPus = await puRepo.findMany({
      where: { [puSemFk]: null },
      orderBy: [{ programmeId: "asc" }, { yearOfStudy: "asc" }],
    });
    if (nullSemPus.length > 0) {
      const byProgYear = new Map();
      for (const pu of nullSemPus) {
        const k = `${pu.programmeId}:${pu.yearOfStudy || 1}`;
        if (!byProgYear.has(k)) byProgYear.set(k, []);
        byProgYear.get(k).push(pu);
      }
      for (const list of byProgYear.values()) {
        const mid = Math.ceil(list.length / 2);
        for (let i = 0; i < list.length; i++) {
          await puRepo.update({
            where: { id: list[i].id },
            data: { [puSemFk]: i < mid ? sem1Id : sem2Id },
          });
        }
      }
      console.log(`[FIX] Assigned explicit Semester 1 / Semester 2 IDs to ${nullSemPus.length} ProgrammeUnit rows.`);
    }
  }

  // 2. Index all ProgrammeUnits by `${programmeId}:${yearOfStudy}:${semNum}`
  const allProgrammeUnits = await puRepo.findMany({
    include: { unit: true },
  });
  const puIndex = new Map();
  for (const pu of allProgrammeUnits) {
    const yr = Number(pu.yearOfStudy || 1);
    const semNum = pu.semesterId ? semesterIdToNum.get(pu.semesterId) || 1 : 1;
    const key = `${pu.programmeId}:${yr}:${semNum}`;
    if (!puIndex.has(key)) puIndex.set(key, []);
    puIndex.get(key).push(pu);
  }

  // 3. Auto-update every student's Year & Semester from User.createdAt and restrict enrollments strictly to that semester
  const sRepo = getRepo(studentModel);
  const uRepo = userModel ? getRepo(userModel) : null;
  const enrRepo = getRepo(enrollmentModel);

  const students = await sRepo.findMany();
  const usersById = new Map();
  if (uRepo) {
    for (const u of await uRepo.findMany()) {
      usersById.set(u.id, u);
    }
  }

  const spYearField = scalarField(studentModel, ["yearOfStudy", "year", "currentYear"]);
  const spSemFk = scalarField(studentModel, ["semesterId", "currentSemesterId"]);
  const spSemNumField = scalarField(studentModel, ["semester", "currentSemester", "sem"]);

  const studentRel = enrollmentModel.relations.find(
    (r) => r.targetModel === studentModel.name || r.targetModel === "User"
  );
  const puRel = enrollmentModel.relations.find((r) => r.targetModel === progUnitModel.name);
  const unitRel = enrollmentModel.relations.find((r) => r.targetModel === "Unit");

  const enrStudentFk =
    studentRel?.fkFields[0] ||
    Object.keys(enrollmentModel.fields).find((f) => !enrollmentModel.fields[f].isRelation && /student.*Id$/i.test(f)) ||
    "studentId";
  const usesUserId = studentRel?.targetModel === "User";
  const enrPuFk =
    puRel?.fkFields[0] ||
    Object.keys(enrollmentModel.fields).find((f) => !enrollmentModel.fields[f].isRelation && /programmeUnit.*Id$/i.test(f));
  const enrUnitFk =
    unitRel?.fkFields[0] ||
    Object.keys(enrollmentModel.fields).find((f) => !enrollmentModel.fields[f].isRelation && /^unitId$/i.test(f));
  const enrSemFk = scalarField(enrollmentModel, ["semesterId"]);
  const enrYearField = scalarField(enrollmentModel, ["yearOfStudy", "year"]);
  const enrSemField = scalarField(enrollmentModel, ["semester", "sem"]);
  const enrAyFk = scalarField(enrollmentModel, ["academicYearId"]);
  const enrAyStr = scalarField(enrollmentModel, ["academicYear"]);

  let defaultAcademicYear = null;
  if (models.AcademicYear) {
    const ays = await getRepo(models.AcademicYear).findMany();
    defaultAcademicYear = ays.find((a) => a.isActive || a.isCurrent) || ays[0] || null;
  }

  let updatedProfiles = 0;
  let totalActiveEnrollments = 0;
  const sampleLogs = [];

  for (const st of students) {
    const user = st.userId ? usersById.get(st.userId) : null;
    const accountCreatedAt = user?.createdAt || st.createdAt || new Date();
    const { yearOfStudy, semesterNumber, elapsedMonths } = computeProgressionFromCreatedAt(accountCreatedAt);
    const targetSemId = semesterNumber === 2 ? sem2Id : sem1Id;

    const profilePatch = {};
    if (spYearField && st[spYearField] !== yearOfStudy) {
      profilePatch[spYearField] = yearOfStudy;
    }
    if (spSemFk && targetSemId && st[spSemFk] !== targetSemId) {
      profilePatch[spSemFk] = targetSemId;
    }
    if (spSemNumField && st[spSemNumField] !== semesterNumber) {
      profilePatch[spSemNumField] = semesterNumber;
    }
    if (Object.keys(profilePatch).length > 0) {
      await sRepo.update({ where: { id: st.id }, data: profilePatch });
      updatedProfiles++;
    }

    const progId = st.programmeId || st.programId;
    if (!progId) continue;

    const studentFkValue = usesUserId ? st.userId : st.id;
    const semesterUnits = puIndex.get(`${progId}:${yearOfStudy}:${semesterNumber}`) || [];
    const validPuIds = new Set(semesterUnits.map((pu) => pu.id));

    const existingEnrs = await enrRepo.findMany({
      where: { [enrStudentFk]: studentFkValue },
    });

    const keptPuIds = new Set();
    for (const enr of existingEnrs) {
      const puId = enrPuFk ? enr[enrPuFk] : null;
      if (!puId || !validPuIds.has(puId)) {
        await enrRepo.delete({ where: { id: enr.id } }).catch(() => {});
      } else {
        keptPuIds.add(puId);
      }
    }

    for (const pu of semesterUnits) {
      if (keptPuIds.has(pu.id)) {
        totalActiveEnrollments++;
        continue;
      }
      const enrData = {
        [enrStudentFk]: studentFkValue,
      };
      if (enrPuFk) enrData[enrPuFk] = pu.id;
      if (enrUnitFk) enrData[enrUnitFk] = pu.unitId;
      if (enrYearField) enrData[enrYearField] = yearOfStudy;
      if (enrSemField) enrData[enrSemField] = semesterNumber;
      if (enrSemFk && targetSemId) enrData[enrSemFk] = targetSemId;
      if (enrAyFk && defaultAcademicYear?.id) enrData[enrAyFk] = defaultAcademicYear.id;
      if (enrAyStr && !enrollmentModel.fields[enrAyStr].hasDefault) {
        enrData[enrAyStr] = defaultAcademicYear?.name || "2025/2026";
      }
      if (enrollmentModel.fields.status && !enrollmentModel.fields.status.hasDefault) {
        const enumVals = enums[enrollmentModel.fields.status.baseType];
        enrData.status = enumVals
          ? enumVals.find((v) => /CONFIRM|ENROLL|ACTIVE|APPROV/i.test(v)) || enumVals[0]
          : "CONFIRMED";
      }
      if (scalarField(enrollmentModel, ["isConfirmed"])) enrData.isConfirmed = true;

      await enrRepo.create({ data: enrData });
      totalActiveEnrollments++;
    }

    if (sampleLogs.length < 10) {
      sampleLogs.push(
        `  - ${user?.email || st.admissionNumber || st.id}: created ${new Date(accountCreatedAt).toISOString().slice(0, 10)} (${elapsedMonths} mos) -> Year ${yearOfStudy}, Semester ${semesterNumber} (${semesterUnits.length} units)`
      );
    }
  }

  console.log(`[OK] Updated ${updatedProfiles} StudentProfile record(s) from User.createdAt.`);
  console.log(`[OK] Synced ${totalActiveEnrollments} semester-exclusive StudentUnitEnrollment rows across ${students.length} students.`);
  if (sampleLogs.length > 0) {
    console.log("\n=== Sample Student Progression & Semester Scoping ===");
    console.log(sampleLogs.join("\n"));
  }

  // 4. Write runtime helper in backend/src/utils/studentProgression.(ts|js)
  const srcDir = path.join(backendDir, "src");
  if (fs.existsSync(srcDir)) {
    const isTs = fs.readdirSync(srcDir, { recursive: true }).some((f) => String(f).endsWith(".ts"));
    const utilsDir = path.join(srcDir, "utils");
    fs.mkdirSync(utilsDir, { recursive: true });
    const helperPath = path.join(utilsDir, isTs ? "studentProgression.ts" : "studentProgression.js");

    const helperCode = isTs
      ? `import { PrismaClient } from "@prisma/client";

export function computeProgressionFromCreatedAt(createdAt: Date | string | null | undefined, now = new Date()) {
  const start = createdAt ? new Date(createdAt) : now;
  if (Number.isNaN(start.getTime())) {
    return { yearOfStudy: 1, semesterNumber: 1 };
  }
  let elapsedMonths =
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) elapsedMonths -= 1;
  elapsedMonths = Math.max(0, elapsedMonths);

  const totalSemestersElapsed = Math.min(7, Math.floor(elapsedMonths / 6));
  const yearOfStudy = Math.min(4, Math.floor(totalSemestersElapsed / 2) + 1);
  const semesterNumber = (totalSemestersElapsed % 2) + 1;
  return { yearOfStudy, semesterNumber };
}

export async function syncStudentSemesterProgression(prisma: PrismaClient, userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { studentProfile: true },
  });
  if (!user || !user.studentProfile) return null;

  const profile = user.studentProfile as any;
  const { yearOfStudy, semesterNumber } = computeProgressionFromCreatedAt(user.createdAt);

  const semesters = await (prisma as any).semester.findMany();
  const targetSem =
    semesters.find((s: any) => {
      const n = Number(s.number ?? s.semesterNumber ?? s.semNumber ?? s.term ?? s.order);
      if (n === 1 || n === 2) return n === semesterNumber;
      const label = String(s.code || s.name || s.title || "");
      return semesterNumber === 2 ? /2|two|second|\\bII\\b/i.test(label) : !/2|two|second|\\bII\\b/i.test(label);
    }) || semesters[0];

  const targetSemId = targetSem?.id || null;
  const updateData: Record<string, any> = {};
  if ("yearOfStudy" in profile && profile.yearOfStudy !== yearOfStudy) {
    updateData.yearOfStudy = yearOfStudy;
  }
  if ("semester" in profile && typeof profile.semester === "number" && profile.semester !== semesterNumber) {
    updateData.semester = semesterNumber;
  }
  if ("semesterId" in profile && targetSemId && profile.semesterId !== targetSemId) {
    updateData.semesterId = targetSemId;
  }
  if ("currentSemesterId" in profile && targetSemId && profile.currentSemesterId !== targetSemId) {
    updateData.currentSemesterId = targetSemId;
  }

  if (Object.keys(updateData).length > 0) {
    await (prisma as any).studentProfile.update({
      where: { id: profile.id },
      data: updateData,
    }).catch(() => {});
  }

  if (profile.programmeId && targetSemId) {
    const validUnits = await (prisma as any).programmeUnit.findMany({
      where: {
        programmeId: profile.programmeId,
        yearOfStudy,
        semesterId: targetSemId,
      },
      include: { unit: true },
    });
    const validIds = new Set(validUnits.map((u: any) => u.id));

    const currentEnrollments = await (prisma as any).studentUnitEnrollment.findMany({
      where: { studentId: profile.id },
    });

    const kept = new Set<string>();
    for (const enr of currentEnrollments) {
      if (!validIds.has(enr.programmeUnitId)) {
        await (prisma as any).studentUnitEnrollment.delete({ where: { id: enr.id } }).catch(() => {});
      } else {
        kept.add(enr.programmeUnitId);
      }
    }

    for (const pu of validUnits) {
      if (!kept.has(pu.id)) {
        await (prisma as any).studentUnitEnrollment
          .create({
            data: {
              studentId: profile.id,
              programmeUnitId: pu.id,
            },
          })
          .catch(() => {});
      }
    }

    return {
      studentProfileId: profile.id,
      programmeId: profile.programmeId,
      yearOfStudy,
      semesterNumber,
      semesterId: targetSemId,
      semesterUnits: validUnits,
    };
  }

  return {
    studentProfileId: profile.id,
    programmeId: profile.programmeId,
    yearOfStudy,
    semesterNumber,
    semesterId: targetSemId,
    semesterUnits: [],
  };
}
`
      : `export function computeProgressionFromCreatedAt(createdAt, now = new Date()) {
  const start = createdAt ? new Date(createdAt) : now;
  if (Number.isNaN(start.getTime())) {
    return { yearOfStudy: 1, semesterNumber: 1 };
  }
  let elapsedMonths =
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) elapsedMonths -= 1;
  elapsedMonths = Math.max(0, elapsedMonths);

  const totalSemestersElapsed = Math.min(7, Math.floor(elapsedMonths / 6));
  const yearOfStudy = Math.min(4, Math.floor(totalSemestersElapsed / 2) + 1);
  const semesterNumber = (totalSemestersElapsed % 2) + 1;
  return { yearOfStudy, semesterNumber };
}

export async function syncStudentSemesterProgression(prisma, userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { studentProfile: true },
  });
  if (!user || !user.studentProfile) return null;

  const profile = user.studentProfile;
  const { yearOfStudy, semesterNumber } = computeProgressionFromCreatedAt(user.createdAt);

  const semesters = await prisma.semester.findMany();
  const targetSem =
    semesters.find((s) => {
      const n = Number(s.number ?? s.semesterNumber ?? s.semNumber ?? s.term ?? s.order);
      if (n === 1 || n === 2) return n === semesterNumber;
      const label = String(s.code || s.name || s.title || "");
      return semesterNumber === 2 ? /2|two|second|\\bII\\b/i.test(label) : !/2|two|second|\\bII\\b/i.test(label);
    }) || semesters[0];

  const targetSemId = targetSem?.id || null;
  const updateData = {};
  if ("yearOfStudy" in profile && profile.yearOfStudy !== yearOfStudy) {
    updateData.yearOfStudy = yearOfStudy;
  }
  if ("semester" in profile && typeof profile.semester === "number" && profile.semester !== semesterNumber) {
    updateData.semester = semesterNumber;
  }
  if ("semesterId" in profile && targetSemId && profile.semesterId !== targetSemId) {
    updateData.semesterId = targetSemId;
  }
  if ("currentSemesterId" in profile && targetSemId && profile.currentSemesterId !== targetSemId) {
    updateData.currentSemesterId = targetSemId;
  }

  if (Object.keys(updateData).length > 0) {
    await prisma.studentProfile.update({
      where: { id: profile.id },
      data: updateData,
    }).catch(() => {});
  }

  if (profile.programmeId && targetSemId) {
    const validUnits = await prisma.programmeUnit.findMany({
      where: {
        programmeId: profile.programmeId,
        yearOfStudy,
        semesterId: targetSemId,
      },
      include: { unit: true },
    });
    const validIds = new Set(validUnits.map((u) => u.id));

    const currentEnrollments = await prisma.studentUnitEnrollment.findMany({
      where: { studentId: profile.id },
    });

    const kept = new Set();
    for (const enr of currentEnrollments) {
      if (!validIds.has(enr.programmeUnitId)) {
        await prisma.studentUnitEnrollment.delete({ where: { id: enr.id } }).catch(() => {});
      } else {
        kept.add(enr.programmeUnitId);
      }
    }

    for (const pu of validUnits) {
      if (!kept.has(pu.id)) {
        await prisma.studentUnitEnrollment
          .create({
            data: {
              studentId: profile.id,
              programmeUnitId: pu.id,
            },
          })
          .catch(() => {});
      }
    }

    return {
      studentProfileId: profile.id,
      programmeId: profile.programmeId,
      yearOfStudy,
      semesterNumber,
      semesterId: targetSemId,
      semesterUnits: validUnits,
    };
  }

  return {
    studentProfileId: profile.id,
    programmeId: profile.programmeId,
    yearOfStudy,
    semesterNumber,
    semesterId: targetSemId,
    semesterUnits: [],
  };
}
`;

    fs.writeFileSync(helperPath, helperCode);
    console.log(`[OK] Wrote runtime progression & semester-filter helper to ${path.relative(ROOT, helperPath)}`);

    console.log("\n=== Backend Routes/Services Referencing Student Units ===");
    for (const rel of fs.readdirSync(srcDir, { recursive: true })) {
      const full = path.join(srcDir, String(rel));
      if (!fs.statSync(full).isFile() || !/\.(ts|js)$/.test(full)) continue;
      if (full === helperPath) continue;
      const lines = fs.readFileSync(full, "utf-8").split("\n");
      const hits = [];
      lines.forEach((ln, idx) => {
        if (/programmeUnit|studentUnitEnrollment|studentProfile/i.test(ln)) {
          hits.push(`    L${idx + 1}: ${ln.trim()}`);
        }
      });
      if (hits.length > 0) {
        console.log(`  File: ${path.relative(ROOT, full)}`);
        console.log(hits.slice(0, 12).join("\n"));
      }
    }
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("[PROGRESSION SYNC ERROR]", err);
  process.exit(1);
});
