#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const ROOT = process.cwd();
const schemaCandidates = [
  path.join(ROOT, "backend", "prisma", "schema.prisma"),
  path.join(ROOT, "prisma", "schema.prisma"),
];
const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
if (!schemaPath) {
  console.error("[ERROR] Could not find prisma/schema.prisma");
  process.exit(1);
}

const backendDir = path.dirname(path.dirname(schemaPath));
const backendSrc = path.join(backendDir, "src");
const localRequire = createRequire(path.join(backendDir, "package.json"));
const { PrismaClient } = localRequire("@prisma/client");

const schemaContent = fs.readFileSync(schemaPath, "utf-8");
const userBlockMatch = schemaContent.match(/model\s+User\s*\{([\s\S]*?)\n\}/);
const userFields = [];
if (userBlockMatch) {
  for (const raw of userBlockMatch[1].split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("//") || line.startsWith("@@")) continue;
    const parts = line.split(/\s+/);
    if (parts.length >= 2) userFields.push({ name: parts[0], type: parts[1] });
  }
}

console.log("=== [1/3] User Schema & Login Handler Inspection ===");
console.log("User fields:", userFields.map((f) => `${f.name}:${f.type}`).join(", "));

const passwordCols = userFields
  .map((f) => f.name)
  .filter((n) => /pass/i.test(n) && !/reset|token|expir|updated|changed/i.test(n));
const passwordCol = passwordCols[0] || "passwordHash";
console.log("Detected password column:", passwordCol);

function findFiles(dir, exts, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist", "build"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) findFiles(full, exts, results);
    else if (exts.some((ext) => entry.name.endsWith(ext))) results.push(full);
  }
  return results;
}

let loginSnippet = "";
for (const bf of findFiles(backendSrc, [".ts", ".js"])) {
  const txt = fs.readFileSync(bf, "utf-8");
  const idx = txt.search(/Invalid username or password/i);
  if (idx !== -1) {
    console.log("Login handler file:", path.relative(ROOT, bf));
    loginSnippet = txt.slice(Math.max(0, idx - 800), Math.min(txt.length, idx + 250));
    break;
  }
}

let bcryptLib = null;
let argon2Lib = null;
try { bcryptLib = localRequire("bcryptjs"); } catch {}
if (!bcryptLib) {
  try { bcryptLib = localRequire("bcrypt"); } catch {}
}
try { argon2Lib = localRequire("argon2"); } catch {}

const useArgon2 = /argon2/i.test(loginSnippet) && Boolean(argon2Lib);
const useSha256 = /createHash\(\s*["']sha256["']\s*\)/i.test(loginSnippet);

async function makeHash(plain) {
  if (useArgon2) return await argon2Lib.hash(plain);
  if (useSha256) return crypto.createHash("sha256").update(plain).digest("hex");
  if (bcryptLib) return await bcryptLib.hash(plain, 10);
  throw new Error("No password hashing library found in backend/node_modules.");
}

async function checkHash(plain, stored) {
  if (!stored) return false;
  if (stored.startsWith("$argon2") && argon2Lib) return await argon2Lib.verify(stored, plain);
  if (/^\$2[aby]\$/.test(stored) && bcryptLib) return await bcryptLib.compare(plain, stored);
  if (/^[a-f0-9]{64}$/i.test(stored)) {
    return crypto.createHash("sha256").update(plain).digest("hex") === stored.toLowerCase();
  }
  return false;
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

async function main() {
  const prisma = new PrismaClient();
  const hashedByRole = {};
  for (const [role, plain] of Object.entries(PASSWORDS_BY_ROLE)) {
    hashedByRole[role] = await makeHash(plain);
  }

  const modelNames = new Set([...schemaContent.matchAll(/model\s+(\w+)\s*\{/g)].map((m) => m[1]));
  const includeObj = {};
  if (userBlockMatch) {
    for (const raw of userBlockMatch[1].split("\n")) {
      const line = raw.trim();
      if (!line || line.startsWith("//") || line.startsWith("@@")) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2 || parts[1].endsWith("[]")) continue;
      const baseType = parts[1].replace("?", "");
      if (modelNames.has(baseType)) includeObj[parts[0]] = true;
    }
  }

  const users = await prisma.user.findMany({
    include: Object.keys(includeObj).length > 0 ? includeObj : undefined,
    orderBy: [{ role: "asc" }, { email: "asc" }],
  });

  console.log(`\n=== [2/3] Updating ${users.length} Users in PostgreSQL ===`);
  for (const u of users) {
    const role = String(u.role || "DEFAULT").toUpperCase();
    const data = { [passwordCol]: hashedByRole[role] || hashedByRole.DEFAULT };
    for (const f of userFields) {
      if (f.type === "Boolean" && /^(?:isActive|isVerified|emailVerified|isApproved)$/i.test(f.name)) {
        data[f.name] = true;
      }
    }
    await prisma.user.update({ where: { id: u.id }, data });
  }

  console.log("\n=== [3/3] Live Verification Results ===");
  const refreshed = await prisma.user.findMany({
    include: Object.keys(includeObj).length > 0 ? includeObj : undefined,
    orderBy: [{ role: "asc" }, { email: "asc" }],
  });

  const target = refreshed.find((u) => JSON.stringify(u).toLowerCase().includes("e202/106202/23"));
  if (target) {
    const passed = await checkHash("ExamGuard@Stu2026!", target[passwordCol]);
    console.log(`Target E202/106202/23 -> Email: ${target.email} | Username: ${target.username || "N/A"} | Hash Check: ${passed ? "PASS" : "FAIL"}`);
  }

  const seenRoles = new Set();
  for (const u of refreshed) {
    const role = String(u.role || "DEFAULT").toUpperCase();
    if (seenRoles.has(role)) continue;
    seenRoles.add(role);
    const plain = PASSWORDS_BY_ROLE[role] || PASSWORDS_BY_ROLE.DEFAULT;
    const passed = await checkHash(plain, u[passwordCol]);
    let regOrStaff = "";
    for (const k of Object.keys(includeObj)) {
      const p = u[k];
      if (p && typeof p === "object") {
        regOrStaff = p.registrationNumber || p.regNumber || p.regNo || p.staffId || p.staffNumber || p.pfNumber || "";
        if (regOrStaff) break;
      }
    }
    console.log(`  [${role}] ${passed ? "PASS" : "FAIL"} | Email: ${u.email}${u.username ? ` | Username: ${u.username}` : ""}${regOrStaff ? ` | Reg/Staff ID: ${regOrStaff}` : ""} | Password: ${plain}`);
  }

  if (loginSnippet) {
    console.log("\n--- Backend Login Lookup Code ---");
    console.log(loginSnippet.trim());
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});
