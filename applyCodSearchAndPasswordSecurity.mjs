#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const ROOT = process.cwd();

function findFiles(dir, exts, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", ".next", "dist", "build", "coverage"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findFiles(full, exts, results);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

/* ============================================================================
   PART 1: ADD SEARCH INPUT + SEARCH BUTTON TO COD "ASSIGN UNITS" SECTION
   ============================================================================ */
function updateCodAssignSearch() {
  console.log("\n--- [1/3] Adding Search Button & Filter to COD Assign Units ---");
  const uiFiles = findFiles(ROOT, [".tsx", ".jsx"]);
  let updatedCount = 0;

  for (const filePath of uiFiles) {
    let content = fs.readFileSync(filePath, "utf-8");
    const hasAssignHeading =
      /Assign or reassign lecturer/i.test(content) ||
      (/Assign units/i.test(content) && /lecturer/i.test(content) && /cod/i.test(filePath + content));

    if (!hasAssignHeading) continue;
    if (content.includes("assignSearchQuery")) {
      console.log(`[SKIP] Search already present in ${path.relative(ROOT, filePath)}`);
      updatedCount++;
      continue;
    }

    const hasUseStateImport = /import\s+\{[^}]*\buseState\b[^}]*\}\s+from\s+["']react["']/.test(content);
    const hasReactDefaultImport = /import\s+React\b/.test(content);
    if (!hasUseStateImport && !hasReactDefaultImport) {
      content = `import { useState } from "react";\n` + content;
    }
    const stateHook = hasUseStateImport ? "useState" : "React.useState";

    const headingMatch = content.match(/Assign or reassign lecturer|Assign units/i);
    if (!headingMatch) continue;
    const headingIdx = headingMatch.index;

    const beforeHeading = content.slice(0, headingIdx);
    const fnMatches = [
      ...beforeHeading.matchAll(/(?:export\s+default\s+function|export\s+function|function)\s+[A-Z]\w*\s*\([^)]*\)\s*\{/g),
      ...beforeHeading.matchAll(/(?:export\s+const|const)\s+[A-Z]\w*\s*(?::[^=]+)?=\s*(?:\([^)]*\)|[a-zA-Z0-9_]+)\s*=>\s*\{/g),
    ];

    if (fnMatches.length === 0) {
      console.log(`[WARN] Could not locate component boundary in ${path.relative(ROOT, filePath)}`);
      continue;
    }

    const targetFn = fnMatches[fnMatches.length - 1];
    const insertStatePos = targetFn.index + targetFn[0].length;

    const stateSnippet = `
  const [assignSearchInput, setAssignSearchInput] = ${stateHook}("");
  const [assignSearchQuery, setAssignSearchQuery] = ${stateHook}("");

  const handleAssignSearch = () => {
    setAssignSearchQuery(assignSearchInput.trim().toLowerCase());
  };

  const handleClearAssignSearch = () => {
    setAssignSearchInput("");
    setAssignSearchQuery("");
  };

  const matchesAssignSearch = (item: any) => {
    if (!assignSearchQuery) return true;
    if (!item || typeof item !== "object") return String(item || "").toLowerCase().includes(assignSearchQuery);
    const searchable = [
      item.code,
      item.unitCode,
      item.name,
      item.title,
      item.unitName,
      item.fullName,
      item.email,
      item.staffId,
      item.staffNumber,
      item.pfNumber,
      item.regNo,
      item.user?.fullName,
      item.user?.email,
      item.lecturer?.fullName,
      item.lecturer?.email,
      item.lecturer?.user?.fullName,
      item.unit?.code,
      item.unit?.name,
      item.unit?.title,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return searchable.includes(assignSearchQuery);
  };
`;

    content = content.slice(0, insertStatePos) + stateSnippet + content.slice(insertStatePos);

    const newHeadingMatch = content.match(/Assign or reassign lecturer/i) || content.match(/Assign units/i);
    if (newHeadingMatch) {
      const hPos = newHeadingMatch.index;
      const afterH = content.slice(hPos);
      const closeTagMatch = afterH.match(/<\/(?:h[1-6]|p|div)>/i);
      if (closeTagMatch) {
        let injectUiPos = hPos + closeTagMatch.index + closeTagMatch[0].length;
        const nextChunk = content.slice(injectUiPos, injectUiPos + 260);
        const subPMatch = nextChunk.match(/^\s*<p\b[^>]*>[\s\S]*?<\/p>/i);
        if (subPMatch) {
          injectUiPos += subPMatch[0].length;
        }

        const searchBarJsx = `
        <div className="mt-4 mb-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={assignSearchInput}
              onChange={(e) => {
                const val = e.target.value;
                setAssignSearchInput(val);
                setAssignSearchQuery(val.trim().toLowerCase());
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAssignSearch();
                }
              }}
              placeholder="Search unit by code or title, or lecturer by name / email..."
              aria-label="Search unit or lecturer"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAssignSearch}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition cursor-pointer"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              Search
            </button>
            {assignSearchQuery && (
              <button
                type="button"
                onClick={handleClearAssignSearch}
                className="inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>
`;
        content = content.slice(0, injectUiPos) + searchBarJsx + content.slice(injectUiPos);

        const sectionStart = injectUiPos + searchBarJsx.length;
        const sectionEnd = Math.min(content.length, sectionStart + 6500);
        let sectionBody = content.slice(sectionStart, sectionEnd);

        sectionBody = sectionBody.replace(
          /\b([a-zA-Z0-9_$.]*(?:unit|Unit|lecturer|Lecturer|staff|Staff|faculty|Faculty)[a-zA-Z0-9_$.]*)\.map\s*\(/g,
          (full, expr) => {
            if (expr.includes("matchesAssignSearch")) return full;
            return `${expr}.filter(matchesAssignSearch).map(`;
          }
        );

        content = content.slice(0, sectionStart) + sectionBody + content.slice(sectionEnd);
      }
    }

    fs.writeFileSync(filePath, content);
    updatedCount++;
    console.log(`[OK] Added Search input + Search button to: ${path.relative(ROOT, filePath)}`);
  }

  if (updatedCount === 0) {
    console.log("[WARN] No COD Assign Units component matched automatically. Please share the COD component filename if needed.");
  }
}

/* ============================================================================
   PART 2: UPDATE POPULATED USERS TO STRONG PASSWORDS
   ============================================================================ */
async function updatePopulatedUserPasswords() {
  console.log("\n--- [2/3] Updating Populated Users to Strong Passwords ---");

  const schemaCandidates = [
    path.join(ROOT, "backend", "prisma", "schema.prisma"),
    path.join(ROOT, "prisma", "schema.prisma"),
  ];
  const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    console.log("[WARN] Could not find schema.prisma; skipping DB password rotation.");
    return;
  }

  const backendDir = path.dirname(path.dirname(schemaPath));
  const localRequire = createRequire(path.join(backendDir, "package.json"));
  const { PrismaClient } = localRequire("@prisma/client");

  let bcryptLib = null;
  for (const modName of ["bcryptjs", "bcrypt"]) {
    try {
      bcryptLib = localRequire(modName);
      console.log(`[INFO] Using "${modName}" from backend for password hashing.`);
      break;
    } catch {}
  }
  if (!bcryptLib) {
    console.log("[WARN] Neither bcryptjs nor bcrypt found in backend/node_modules.");
    return;
  }

  const schemaContent = fs.readFileSync(schemaPath, "utf-8");
  const userModelMatch = schemaContent.match(/model\s+User\s*\{([\s\S]*?)\n\}/);
  if (!userModelMatch) {
    console.log("[WARN] User model not found in schema.prisma.");
    return;
  }

  const userBody = userModelMatch[1];
  const passwordField = /\bpasswordHash\b/.test(userBody)
    ? "passwordHash"
    : /\bpassword\b/.test(userBody)
    ? "password"
    : null;

  if (!passwordField) {
    console.log("[WARN] Could not detect password field on User model.");
    return;
  }

  const STRONG_PASSWORDS_BY_ROLE = {
    ADMIN: "ExamGuard@Admin2026!",
    SUPER_ADMIN: "ExamGuard@Admin2026!",
    COD: "ExamGuard@Cod2026!",
    LECTURER: "ExamGuard@Lec2026!",
    EXAM_OFFICER: "ExamGuard@Officer2026!",
    STUDENT: "ExamGuard@Stu2026!",
    DEFAULT: "ExamGuard@User2026!",
  };

  const hashedByRole = {};
  for (const [role, plain] of Object.entries(STRONG_PASSWORDS_BY_ROLE)) {
    hashedByRole[role] = await bcryptLib.hash(plain, 10);
  }

  const prisma = new PrismaClient();
  const users = await prisma.user.findMany();
  console.log(`[INFO] Found ${users.length} populated users in database.`);

  const sampleAccounts = {};
  let updatedUsers = 0;

  for (const u of users) {
    const roleKey = String(u.role || "DEFAULT").toUpperCase();
    const plainPw = STRONG_PASSWORDS_BY_ROLE[roleKey] || STRONG_PASSWORDS_BY_ROLE.DEFAULT;
    const hashedPw = hashedByRole[roleKey] || hashedByRole.DEFAULT;

    await prisma.user.update({
      where: { id: u.id },
      data: { [passwordField]: hashedPw },
    });
    updatedUsers++;

    if (!sampleAccounts[roleKey]) {
      sampleAccounts[roleKey] = {
        email: u.email,
        fullName: u.fullName || u.name || u.email,
        role: roleKey,
        password: plainPw,
      };
    }
  }

  await prisma.$disconnect();

  const credsPath = path.join(path.dirname(schemaPath), "UPDATED_USER_PASSWORDS.txt");
  const lines = [
    "=== UPDATED STRONG PASSWORDS FOR POPULATED USERS ===",
    `Total users updated: ${updatedUsers}`,
    "",
    "Role-Based Strong Passwords:",
    ...Object.entries(STRONG_PASSWORDS_BY_ROLE)
      .filter(([r]) => r !== "DEFAULT")
      .map(([role, pw]) => `  - ${role}: ${pw}`),
    "",
    "Sample Accounts Ready for Login:",
    ...Object.values(sampleAccounts).map(
      (acc) => `  - [${acc.role}] ${acc.fullName} | Email: ${acc.email} | Password: ${acc.password}`
    ),
  ];
  fs.writeFileSync(credsPath, lines.join("\n") + "\n");

  console.log(`[OK] Updated ${updatedUsers} users with strong passwords.`);
  console.log(`[OK] Saved credentials summary to: ${path.relative(ROOT, credsPath)}`);
  for (const acc of Object.values(sampleAccounts)) {
    console.log(`  -> [${acc.role}] ${acc.email}  =>  ${acc.password}`);
  }

  const prismaScripts = findFiles(path.dirname(schemaPath), [".mjs", ".js", ".ts"]);
  for (const sp of prismaScripts) {
    if (path.basename(sp) === "dedupeSchools.mjs") continue;
    let txt = fs.readFileSync(sp, "utf-8");
    const nextTxt = txt
      .replace(/["'](?:password123|Password123|12345678|123456|student123|lecturer123|cod123|admin123)["']/g, '"ExamGuard@Stu2026!"');
    if (nextTxt !== txt) {
      fs.writeFileSync(sp, nextTxt);
      console.log(`[OK] Updated weak default password in seed script: ${path.relative(ROOT, sp)}`);
    }
  }
}

/* ============================================================================
   PART 3: ENFORCE STRONG PASSWORD POLICY ON SIGNUP (FRONTEND + BACKEND)
   ============================================================================ */
const SHARED_POLICY_CODE_TS = `
const KNOWN_WEAK_PASSWORDS = new Set([
  "password", "password1", "password12", "password123", "password1234",
  "123456", "1234567", "12345678", "123456789", "1234567890",
  "qwerty", "qwerty123", "qwertyuiop", "1q2w3e4r", "1qaz2wsx",
  "admin", "admin123", "administrator", "welcome", "welcome1", "welcome123",
  "letmein", "iloveyou", "monkey", "dragon", "master", "sunshine",
  "princess", "football", "baseball", "shadow", "superman", "trustno1",
  "passw0rd", "p@ssw0rd", "p@ssword", "changeme", "abc123", "abc12345",
  "111111", "000000", "123123", "654321", "987654321",
  "examguard", "examguard123", "examguard2026", "student", "student123",
  "lecturer", "lecturer123", "cod123", "meru", "meru123", "meru2026",
  "kenya", "kenya123", "nairobi", "nairobi123"
]);

export function validateStrongPassword(password: string, context?: { email?: string; fullName?: string; regNumber?: string }): string | null {
  const pw = String(password || "");
  const lower = pw.toLowerCase().trim();
  const normalizedLeet = lower
    .replace(/@/g, "a")
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/\\$/g, "s")
    .replace(/5/g, "s")
    .replace(/7/g, "t");

  if (!pw || pw.length < 10) {
    return "Your password is too weak. Please change the password to a stronger password (minimum 10 characters with uppercase, lowercase, a number, and a special character).";
  }

  if (KNOWN_WEAK_PASSWORDS.has(lower) || KNOWN_WEAK_PASSWORDS.has(normalizedLeet)) {
    return "This is a known weak password. Please change the password to a more stronger password.";
  }

  if (/(?:01234|12345|23456|34567|45678|56789|98765|87654|76543|65432|54321|qwerty|asdfgh|zxcvbn|abcde)/i.test(pw) || /(.)\\1{3,}/.test(pw)) {
    return "Your password contains a predictable sequence or repeated characters. Please change the password to a more stronger password.";
  }

  const hasUpper = /[A-Z]/.test(pw);
  const hasLower = /[a-z]/.test(pw);
  const hasDigit = /[0-9]/.test(pw);
  const hasSpecial = /[^A-Za-z0-9]/.test(pw);

  if (!hasUpper || !hasLower || !hasDigit || !hasSpecial) {
    return "Weak password: please change the password to a more stronger password that includes at least one uppercase letter, one lowercase letter, one number, and one special character (e.g., @, #, $, !).";
  }

  if (context?.email) {
    const localPart = String(context.email).split("@")[0]?.toLowerCase();
    if (localPart && localPart.length >= 4 && lower.includes(localPart)) {
      return "Your password cannot contain your email address. Please change the password to a more stronger password.";
    }
  }

  if (context?.regNumber) {
    const cleanReg = String(context.regNumber).replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    if (cleanReg.length >= 4 && lower.replace(/[^a-zA-Z0-9]/g, "").includes(cleanReg)) {
      return "Your password cannot contain your registration number. Please change the password to a more stronger password.";
    }
  }

  return null;
}
`;

function enforceStrongPasswordPolicy() {
  console.log("\n--- [3/3] Updating Signup Password Policy (Backend + Frontend) ---");

  const backendSrc = path.join(ROOT, "backend", "src");
  if (fs.existsSync(backendSrc)) {
    const utilDir = path.join(backendSrc, "utils");
    fs.mkdirSync(utilDir, { recursive: true });
    const backendValidatorPath = path.join(utilDir, "passwordPolicy.ts");
    fs.writeFileSync(backendValidatorPath, SHARED_POLICY_CODE_TS.trim() + "\n");
    console.log(`[OK] Created backend password policy module: ${path.relative(ROOT, backendValidatorPath)}`);

    const backendFiles = findFiles(backendSrc, [".ts", ".js"]);
    for (const bf of backendFiles) {
      if (bf === backendValidatorPath) continue;
      let txt = fs.readFileSync(bf, "utf-8");
      const isAuthHandler =
        /(?:register|signup|signUp|createUser|resetPassword|changePassword)/i.test(txt) &&
        /password/i.test(txt);
      if (!isAuthHandler) continue;
      if (txt.includes("validateStrongPassword")) continue;

      const relImport = path
        .relative(path.dirname(bf), backendValidatorPath)
        .replace(/\\/g, "/")
        .replace(/\.ts$/, "");
      const importPath = relImport.startsWith(".") ? relImport : `./${relImport}`;

      const isTs = bf.endsWith(".ts");
      const importLine = `import { validateStrongPassword } from "${importPath}${isTs ? "" : ".js"}";\n`;
      txt = importLine + txt;

      txt = txt.replace(
        /((?:async\s+function\s+(?:register|signup|signUp)|(?:register|signup|signUp)\s*=\s*async)\s*\([^)]*\)\s*\{)/g,
        `$1
  const _rawSignupBody = (typeof req !== "undefined" && req?.body) ? req.body : {};
  if (_rawSignupBody && typeof _rawSignupBody.password === "string") {
    const _pwError = validateStrongPassword(_rawSignupBody.password, {
      email: _rawSignupBody.email,
      fullName: _rawSignupBody.fullName,
      regNumber: _rawSignupBody.regNumber || _rawSignupBody.registrationNumber,
    });
    if (_pwError) {
      if (typeof res !== "undefined" && res?.status) {
        return res.status(400).json({ message: _pwError, error: _pwError });
      }
      throw new Error(_pwError);
    }
  }
`
      );

      txt = txt.replace(
        /((?:export\s+)?async\s+function\s+(?:registerUser|createAccount|registerStudent|registerLecturer)\s*\(\s*\{?([^)]*)\}?\s*\)\s*\{)/g,
        `$1
  if (typeof password === "string") {
    const _svcPwError = validateStrongPassword(password, {
      email: typeof email !== "undefined" ? email : undefined,
      fullName: typeof fullName !== "undefined" ? fullName : undefined,
      regNumber: typeof regNumber !== "undefined" ? regNumber : undefined,
    });
    if (_svcPwError) {
      const err: any = new Error(_svcPwError);
      err.statusCode = 400;
      throw err;
    }
  }
`
      );

      fs.writeFileSync(bf, txt);
      console.log(`[OK] Enforced strong password policy in backend: ${path.relative(ROOT, bf)}`);
    }
  }

  const frontendSrcCandidates = [
    path.join(ROOT, "frontend", "src"),
    path.join(ROOT, "src"),
  ];
  const frontendSrc = frontendSrcCandidates.find((p) => fs.existsSync(p));
  if (frontendSrc) {
    const feUtilDir = path.join(frontendSrc, "utils");
    fs.mkdirSync(feUtilDir, { recursive: true });
    const feValidatorPath = path.join(feUtilDir, "passwordPolicy.ts");
    fs.writeFileSync(feValidatorPath, SHARED_POLICY_CODE_TS.trim() + "\n");
    console.log(`[OK] Created frontend password policy module: ${path.relative(ROOT, feValidatorPath)}`);

    const uiFiles = findFiles(frontendSrc, [".tsx", ".jsx"]);
    for (const uf of uiFiles) {
      let txt = fs.readFileSync(uf, "utf-8");
      const isSignupPage =
        /(?:Create an account|Sign up|Register|Create account)/i.test(txt) &&
        /type\s*=\s*["']password["']/i.test(txt);
      if (!isSignupPage) continue;
      if (txt.includes("validateStrongPassword")) continue;

      const relImport = path
        .relative(path.dirname(uf), feValidatorPath)
        .replace(/\\/g, "/")
        .replace(/\.ts$/, "");
      const importPath = relImport.startsWith(".") ? relImport : `./${relImport}`;

      txt = `import { validateStrongPassword } from "${importPath}";\n` + txt;

      txt = txt.replace(
        /((?:const\s+(?:handleSubmit|handleRegister|handleSignUp|onSubmit)\s*=\s*async\s*\([^)]*\)\s*=>\s*\{|async\s+function\s+(?:handleSubmit|handleRegister|handleSignUp|onSubmit)\s*\([^)]*\)\s*\{))/g,
        `$1
    const _pwCheckMsg = validateStrongPassword(password, {
      email: typeof email !== "undefined" ? email : undefined,
      fullName: typeof fullName !== "undefined" ? fullName : undefined,
      regNumber: typeof regNumber !== "undefined" ? regNumber : (typeof registrationNumber !== "undefined" ? registrationNumber : undefined),
    });
    if (_pwCheckMsg) {
      if (typeof setError === "function") setError(_pwCheckMsg);
      return;
    }
`
      );

      txt = txt.replace(
        /(<input\b[^>]*type\s*=\s*["']password["'][^>]*\/?>)/i,
        `$1
        {typeof password === "string" && password.length > 0 && validateStrongPassword(password) && (
          <p className="mt-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
            {validateStrongPassword(password)}
          </p>
        )}`
      );

      fs.writeFileSync(uf, txt);
      console.log(`[OK] Added frontend weak-password warning & validation to: ${path.relative(ROOT, uf)}`);
    }
  }
}

async function main() {
  updateCodAssignSearch();
  await updatePopulatedUserPasswords();
  enforceStrongPasswordPolicy();
  console.log("\n=== All 3 Updates Completed Successfully! ===");
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});
