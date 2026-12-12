#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const ROOT = process.cwd();
const schemaCandidates = [
  path.join(ROOT, "backend", "prisma", "schema.prisma"),
  path.join(ROOT, "prisma", "schema.prisma"),
];
const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
if (!schemaPath) {
  console.error("Could not find schema.prisma");
  process.exit(1);
}

const schemaContent = fs.readFileSync(schemaPath, "utf-8");
const modelNames = new Set(
  [...schemaContent.matchAll(/model\s+(\w+)\s*\{/g)].map((m) => m[1])
);

const userBlockMatch = schemaContent.match(/model\s+User\s*\{([\s\S]*?)\n\}/);
const includeObj = {};
if (userBlockMatch) {
  for (const rawLine of userBlockMatch[1].split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("//") || line.startsWith("@@")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const [fieldName, rawType] = parts;
    if (rawType.endsWith("[]")) continue;
    const baseType = rawType.replace("?", "");
    if (modelNames.has(baseType)) {
      includeObj[fieldName] = true;
    }
  }
}

const PASSWORDS_BY_ROLE = {
  ADMIN: "ExamGuard@Admin2026!",
  SUPER_ADMIN: "ExamGuard@Admin2026!",
  COD: "ExamGuard@Cod2026!",
  LECTURER: "ExamGuard@Lec2026!",
  EXAM_OFFICER: "ExamGuard@Officer2026!",
  STUDENT: "ExamGuard@Stu2026!",
  DEFAULT: "ExamGuard@User2026!",
};

const backendDir = path.dirname(path.dirname(schemaPath));
const localRequire = createRequire(path.join(backendDir, "package.json"));
const { PrismaClient } = localRequire("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    include: Object.keys(includeObj).length > 0 ? includeObj : undefined,
    orderBy: [{ role: "asc" }, { email: "asc" }],
  });

  const grouped = {};
  for (const u of users) {
    const role = String(u.role || "DEFAULT").toUpperCase();
    if (!grouped[role]) grouped[role] = [];

    let loginId = "";
    for (const relKey of Object.keys(includeObj)) {
      const profile = u[relKey];
      if (profile && typeof profile === "object") {
        const candidate =
          profile.registrationNumber ||
          profile.regNumber ||
          profile.regNo ||
          profile.staffId ||
          profile.staffNumber ||
          profile.pfNumber ||
          profile.employeeId;
        if (candidate) {
          loginId = String(candidate);
          break;
        }
      }
    }

    const name = u.fullName || u.name || "-";
    const password = PASSWORDS_BY_ROLE[role] || PASSWORDS_BY_ROLE.DEFAULT;
    grouped[role].push({ name, email: u.email, loginId, password });
  }

  const outLines = [
    "================================================================================",
    `  EXAMGUARD PRESENTATION DEMO CREDENTIALS (TOTAL USERS: ${users.length})`,
    "================================================================================",
  ];

  for (const [role, list] of Object.entries(grouped)) {
    outLines.push(`\n[ ${role} ] (${list.length} user${list.length === 1 ? "" : "s"}) — Password: ${PASSWORDS_BY_ROLE[role] || PASSWORDS_BY_ROLE.DEFAULT}`);
    outLines.push("-".repeat(80));
    for (const item of list) {
      const idTag = item.loginId ? ` | Login ID: ${item.loginId}` : "";
      outLines.push(`  • ${item.name} | Email: ${item.email}${idTag} | Pass: ${item.password}`);
    }
  }

  const outputText = outLines.join("\n") + "\n";
  const outPath = path.join(path.dirname(schemaPath), "ALL_DEMO_CREDENTIALS.txt");
  fs.writeFileSync(outPath, outputText);
  console.log(outputText);
  console.log(`Saved full list to: ${path.relative(ROOT, outPath)}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
