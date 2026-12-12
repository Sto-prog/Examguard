#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function locateFiles() {
  const schemaCandidates = [
    path.join(__dirname, "schema.prisma"),
    path.join(process.cwd(), "backend", "prisma", "schema.prisma"),
    path.join(process.cwd(), "prisma", "schema.prisma"),
  ];
  const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
  if (!schemaPath) throw new Error("Could not find prisma/schema.prisma");

  const dataCandidates = [
    path.join(__dirname, "mustAcademicData.json"),
    path.join(__dirname, "..", "src", "data", "mustAcademicData.json"),
    path.join(process.cwd(), "backend", "src", "data", "mustAcademicData.json"),
    path.join(process.cwd(), "src", "data", "mustAcademicData.json"),
  ];
  const dataPath = dataCandidates.find((p) => fs.existsSync(p)) || null;

  return { schemaPath, dataPath };
}

function parseSchema(schemaContent) {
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
      const isUnique = /@unique\b/.test(line);
      const relMatch = line.match(/@relation\([^)]*fields:\s*\[([^\]]+)\]/);

      fields[fieldName] = {
        fieldName,
        baseType,
        isOptional,
        isList,
        isUnique,
        raw: line,
      };

      if (relMatch) {
        const fkFields = relMatch[1].split(",").map((s) => s.trim());
        relations.push({
          relationField: fieldName,
          targetModel: baseType,
          isOptional,
          fkFields,
        });
      }
    }

    models[mName] = { name: mName, fields, relations };
  }

  return models;
}

const KNOWN_MUST_SCHOOLS = {
  "school of computing and informatics": {
    baseName: "School of Computing and Informatics",
    abbr: "SCI",
  },
  "school of engineering and architecture": {
    baseName: "School of Engineering and Architecture",
    abbr: "SEA",
  },
  "school of pure and applied sciences": {
    baseName: "School of Pure and Applied Sciences",
    abbr: "SPAS",
  },
  "school of business and economics": {
    baseName: "School of Business and Economics",
    abbr: "SBE",
  },
  "school of agriculture and food science": {
    baseName: "School of Agriculture and Food Science",
    abbr: "SAFS",
  },
  "school of education": {
    baseName: "School of Education",
    abbr: "SED",
  },
  "school of health sciences": {
    baseName: "School of Health Sciences",
    abbr: "SHS",
  },
  "school of nursing": {
    baseName: "School of Nursing",
    abbr: "SON",
  },
};

function normalizeKey(rawName) {
  return String(rawName || "")
    .replace(/\s*\([A-Za-z0-9_-]{2,10}\)\s*$/g, "")
    .replace(/&/g, " and ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function extractExistingAbbr(rawName) {
  const m = String(rawName || "").match(/\(([A-Za-z0-9_-]{2,10})\)\s*$/);
  return m ? m[1].toUpperCase() : null;
}

function deriveAbbrFromName(cleanBaseName) {
  const stopWords = new Set(["of", "and", "the", "for", "in", "on", "at", "to"]);
  const words = cleanBaseName
    .replace(/&/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const initials = words
    .filter((w) => !stopWords.has(w.toLowerCase()))
    .map((w) => w[0].toUpperCase())
    .join("");
  return initials.length >= 2 ? initials : words.map((w) => w[0].toUpperCase()).join("");
}

function resolveCanonicalSchool(records) {
  let explicitAbbr = null;
  let validCodeAbbr = null;
  let cleanestBaseName = null;

  for (const r of records) {
    const raw = String(r.name || "").trim();
    const abbr = extractExistingAbbr(raw);
    if (abbr) explicitAbbr = abbr;

    const base = raw.replace(/\s*\([A-Za-z0-9_-]{2,10}\)\s*$/g, "").replace(/\s+/g, " ").trim();
    if (base && (!cleanestBaseName || base.length > cleanestBaseName.length)) {
      cleanestBaseName = base;
    }

    if (r.code && /^[A-Z]{2,8}$/.test(String(r.code).trim()) && !String(r.code).startsWith("MUST_")) {
      validCodeAbbr = String(r.code).trim().toUpperCase();
    }
  }

  const key = normalizeKey(cleanestBaseName);
  const known = KNOWN_MUST_SCHOOLS[key];
  const finalBase = known ? known.baseName : cleanestBaseName;
  const finalAbbr = known ? known.abbr : explicitAbbr || validCodeAbbr || deriveAbbrFromName(finalBase);

  return {
    baseName: finalBase,
    abbr: finalAbbr,
    formattedName: `${finalBase} (${finalAbbr})`,
  };
}

async function main() {
  const { schemaPath, dataPath } = locateFiles();
  const schemaContent = fs.readFileSync(schemaPath, "utf-8");
  const models = parseSchema(schemaContent);
  const modelNamesSet = new Set(Object.keys(models));

  const prismaRootDir = path.dirname(path.dirname(schemaPath));
  const localRequire = createRequire(path.join(prismaRootDir, "package.json"));
  const { PrismaClient } = localRequire("@prisma/client");
  const prisma = new PrismaClient();
  const getRepo = (model) => prisma[model.name.charAt(0).toLowerCase() + model.name.slice(1)];

  const schoolModel = Object.values(models).find((m) => m.name.toLowerCase() === "school");
  if (!schoolModel) {
    console.log("[INFO] No School model found in schema.prisma.");
    await prisma.$disconnect();
    return;
  }

  function getReferencers(targetModelName) {
    const refs = [];
    for (const model of Object.values(models)) {
      for (const rel of model.relations) {
        if (rel.targetModel === targetModelName) {
          for (const fkField of rel.fkFields) {
            refs.push({ model, fkField });
          }
        }
      }
    }
    return refs;
  }

  function scalarWhereForRow(model, row) {
    const where = {};
    for (const [k, v] of Object.entries(row)) {
      const f = model.fields[k];
      if (!f || f.isList || modelNamesSet.has(f.baseType)) continue;
      if (v === null || v === undefined || v instanceof Date) continue;
      where[k] = v;
    }
    return where;
  }

  async function findCollidingKeeper(childModel, childRepo, row, fkField, newParentId) {
    const matchCandidates = ["code", "unitId", "examId", "userId", "email", "name", "title"];
    for (const cand of matchCandidates) {
      if (childModel.fields[cand] && row[cand] !== undefined && row[cand] !== null) {
        const match = await childRepo.findFirst({
          where: { [fkField]: newParentId, [cand]: row[cand] },
        });
        if (match) return match;
      }
    }
    return await childRepo.findFirst({ where: { [fkField]: newParentId } });
  }

  async function reassignOrMergeChildren(parentModelName, oldParentId, newParentId, visited = new Set()) {
    const visitKey = `${parentModelName}:${oldParentId}->${newParentId}`;
    if (visited.has(visitKey) || oldParentId === newParentId) return;
    visited.add(visitKey);

    const referencers = getReferencers(parentModelName);
    for (const { model: childModel, fkField } of referencers) {
      const childRepo = getRepo(childModel);
      try {
        const res = await childRepo.updateMany({
          where: { [fkField]: oldParentId },
          data: { [fkField]: newParentId },
        });
        if (res.count > 0) {
          console.log(`  -> Reassigned ${res.count} "${childModel.name}" rows`);
        }
      } catch {
        const rows = await childRepo.findMany({ where: { [fkField]: oldParentId } });
        for (const row of rows) {
          const hasId = Boolean(childModel.fields.id && row.id);
          try {
            if (hasId) {
              await childRepo.update({
                where: { id: row.id },
                data: { [fkField]: newParentId },
              });
            } else {
              await childRepo.updateMany({
                where: scalarWhereForRow(childModel, row),
                data: { [fkField]: newParentId },
              });
            }
          } catch {
            if (hasId) {
              const collidingKeeper = await findCollidingKeeper(childModel, childRepo, row, fkField, newParentId);
              if (collidingKeeper && collidingKeeper.id && collidingKeeper.id !== row.id) {
                await reassignOrMergeChildren(childModel.name, row.id, collidingKeeper.id, new Set(visited));
              }
              await childRepo.delete({ where: { id: row.id } });
              console.log(`  -> Merged & removed duplicate "${childModel.name}" (${row.code || row.name || row.id})`);
            } else {
              await childRepo.deleteMany({ where: scalarWhereForRow(childModel, row) });
            }
          }
        }
      }
    }
  }

  const sRepo = getRepo(schoolModel);
  const allSchools = await sRepo.findMany();
  console.log(`[INFO] Found ${allSchools.length} total records in "${schoolModel.name}".`);

  const groups = new Map();
  for (const sch of allSchools) {
    const key = normalizeKey(sch.name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(sch);
  }

  const usedCodes = new Set(
    allSchools
      .map((s) => s.code)
      .filter((c) => c && /^[A-Z]{2,8}$/.test(String(c)))
  );

  for (const [, records] of groups.entries()) {
    const { abbr, formattedName } = resolveCanonicalSchool(records);

    const keeper =
      records.find((r) => extractExistingAbbr(r.name) === abbr) ||
      records.find((r) => extractExistingAbbr(r.name) !== null) ||
      records[0];

    const duplicates = records.filter((r) => r.id !== keeper.id);

    for (const dup of duplicates) {
      await reassignOrMergeChildren(schoolModel.name, dup.id, keeper.id);
      await sRepo.delete({ where: { id: dup.id } });
      console.log(`  -> Deleted duplicate School: "${dup.name}" (${dup.id})`);
    }

    const updateData = { name: formattedName };
    for (const codeField of ["code", "shortCode", "abbreviation", "abbr"]) {
      if (schoolModel.fields[codeField] && !modelNamesSet.has(schoolModel.fields[codeField].baseType)) {
        if (keeper[codeField] === abbr || !usedCodes.has(abbr)) {
          updateData[codeField] = abbr;
          usedCodes.add(abbr);
        }
      }
    }

    await sRepo.update({
      where: { id: keeper.id },
      data: updateData,
    });

    console.log(`[OK] Canonical School: "${formattedName}"${duplicates.length ? ` (merged ${duplicates.length} duplicate)` : ""}`);
  }

  // Normalize any plain scalar `school` string fields on other models
  for (const model of Object.values(models)) {
    const schoolScalar = model.fields.school;
    if (schoolScalar && !schoolScalar.isList && !modelNamesSet.has(schoolScalar.baseType)) {
      const repo = getRepo(model);
      const rows = await repo.findMany();
      for (const row of rows) {
        if (!row.school) continue;
        const { formattedName } = resolveCanonicalSchool([{ name: row.school }]);
        if (row.school !== formattedName) {
          await repo.update({ where: { id: row.id }, data: { school: formattedName } });
        }
      }
    }
  }

  // Update mustAcademicData.json if present
  if (dataPath && fs.existsSync(dataPath)) {
    const json = JSON.parse(fs.readFileSync(dataPath, "utf-8"));
    if (Array.isArray(json.courses)) {
      for (const c of json.courses) {
        if (c.school) {
          c.school = resolveCanonicalSchool([{ name: c.school }]).formattedName;
        }
      }
    }
    fs.writeFileSync(dataPath, JSON.stringify(json, null, 2));
  }

  // Ensure populateMustAcademics.mjs always uses "<Full Name> (<ABBR>)"
  const popScriptPath = path.join(__dirname, "populateMustAcademics.mjs");
  if (fs.existsSync(popScriptPath)) {
    let popContent = fs.readFileSync(popScriptPath, "utf-8");
    popContent = popContent.replace(
      /"School of Computing and Informatics"/g,
      '"School of Computing and Informatics (SCI)"'
    );
    fs.writeFileSync(popScriptPath, popContent);
  }

  const finalSchools = await sRepo.findMany({ orderBy: { name: "asc" } });
  console.log("\n=== Final Deduplicated Schools in Database ===");
  for (const s of finalSchools) {
    console.log(`  - ${s.name}${s.code ? ` [code: ${s.code}]` : ""}`);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("[SCHOOL DEDUPE ERROR]", err);
  process.exit(1);
});
