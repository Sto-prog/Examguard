#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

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

function cleanupPreviousSearch(content) {
  let cleaned = content;

  cleaned = cleaned.replace(
    /\n\s*const \[assignSearchInput, setAssignSearchInput\][\s\S]*?const matchesAssignSearch = \(item: any\) => \{[\s\S]*?return searchable\.includes\(assignSearchQuery\);\s*\};\s*\n/g,
    "\n"
  );

  cleaned = cleaned.replace(
    /\n\s*<div className="mt-4 mb-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">[\s\S]*?aria-label="Search unit or lecturer"[\s\S]*?<\/div>\s*<\/div>\s*\n/g,
    "\n"
  );

  cleaned = cleaned.replace(/\.filter\(matchesAssignSearch\)/g, "");

  return cleaned;
}

function findSelectBlock(source, startIdx) {
  const selectOpen = source.indexOf("<select", startIdx);
  if (selectOpen === -1) return null;
  const selectCloseTag = source.indexOf("</select>", selectOpen);
  if (selectCloseTag === -1) return null;
  return {
    start: selectOpen,
    end: selectCloseTag + "</select>".length,
    jsx: source.slice(selectOpen, selectCloseTag + "</select>".length),
  };
}

function injectOptionFilter(selectJsx, queryVarName, helperFnName) {
  return selectJsx.replace(
    /\.map\s*\(\s*\(?\s*([a-zA-Z0-9_$]+)(?:\s*,\s*[a-zA-Z0-9_$]+)?\s*\)?\s*=>/,
    (fullMatch, itemVar) => {
      if (selectJsx.includes(helperFnName)) return fullMatch;
      return `.filter((${itemVar}: any) => ${helperFnName}(${itemVar}, ${queryVarName})).map(${fullMatch.slice(fullMatch.indexOf("(") + 1)}`;
    }
  );
}

function main() {
  const uiFiles = findFiles(ROOT, [".tsx", ".jsx"]);
  let cleanedFiles = 0;
  let updatedTarget = false;

  for (const filePath of uiFiles) {
    const original = fs.readFileSync(filePath, "utf-8");
    let content = cleanupPreviousSearch(original);

    if (content !== original) {
      cleanedFiles++;
    }

    const hasAllocationForm =
      /Assign or reassign lecturer/i.test(content) &&
      /PROGRAMME UNIT OFFERING/i.test(content);

    if (!hasAllocationForm) {
      if (content !== original) {
        fs.writeFileSync(filePath, content);
        console.log(`[CLEANED] Removed misplaced search bar from: ${path.relative(ROOT, filePath)}`);
      }
      continue;
    }

    if (content.includes("unitSearchOpen") && content.includes("lecturerSearchOpen")) {
      fs.writeFileSync(filePath, content);
      console.log(`[SKIP] Side-by-side unit & lecturer search buttons already exist in: ${path.relative(ROOT, filePath)}`);
      updatedTarget = true;
      continue;
    }

    const hasUseStateImport = /import\s+\{[^}]*\buseState\b[^}]*\}\s+from\s+["']react["']/.test(content);
    const hasReactDefaultImport = /import\s+React\b/.test(content);
    if (!hasUseStateImport && !hasReactDefaultImport) {
      content = `import { useState } from "react";\n` + content;
    }
    const stateHook = hasUseStateImport ? "useState" : "React.useState";

    const formHeadingMatch = content.match(/Assign or reassign lecturer/i);
    const beforeHeading = content.slice(0, formHeadingMatch.index);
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

    const searchStateSnippet = `
  const [unitSearchOpen, setUnitSearchOpen] = ${stateHook}(false);
  const [unitSearchQuery, setUnitSearchQuery] = ${stateHook}("");
  const [lecturerSearchOpen, setLecturerSearchOpen] = ${stateHook}(false);
  const [lecturerSearchQuery, setLecturerSearchQuery] = ${stateHook}("");

  const matchesUnitOption = (u: any, q: string) => {
    const query = q.trim().toLowerCase();
    if (!query) return true;
    if (!u || typeof u !== "object") return String(u || "").toLowerCase().includes(query);
    const hay = [
      u.code,
      u.unitCode,
      u.name,
      u.title,
      u.unitName,
      u.programmeName,
      u.programme?.name,
      u.programme?.code,
      u.unit?.code,
      u.unit?.name,
      u.unit?.title,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(query);
  };

  const matchesLecturerOption = (lec: any, q: string) => {
    const query = q.trim().toLowerCase();
    if (!query) return true;
    if (!lec || typeof lec !== "object") return String(lec || "").toLowerCase().includes(query);
    const hay = [
      lec.fullName,
      lec.name,
      lec.email,
      lec.staffId,
      lec.staffNumber,
      lec.employeeId,
      lec.pfNumber,
      lec.user?.fullName,
      lec.user?.name,
      lec.user?.email,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(query);
  };
`;

    content = content.slice(0, insertStatePos) + searchStateSnippet + content.slice(insertStatePos);

    // 1. Left side of PROGRAMME UNIT OFFERING dropdown -> Search Units
    const unitLabelMatch = content.match(/PROGRAMME UNIT OFFERING/i);
    if (!unitLabelMatch) {
      console.log(`[WARN] Could not find PROGRAMME UNIT OFFERING label in ${path.relative(ROOT, filePath)}`);
      continue;
    }
    const unitSelect = findSelectBlock(content, unitLabelMatch.index);
    if (!unitSelect) {
      console.log(`[WARN] Could not find <select> after PROGRAMME UNIT OFFERING`);
      continue;
    }

    const filteredUnitSelectJsx = injectOptionFilter(
      unitSelect.jsx,
      "unitSearchQuery",
      "matchesUnitOption"
    ).replace(/<select\b([^>]*)className=(["'`])([^"'`]*)\2/, '<select$1className=$2$3 flex-1 min-w-0$2');

    const unitWrappedJsx = `<div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (unitSearchOpen && unitSearchQuery) {
                          setUnitSearchQuery("");
                        }
                        setUnitSearchOpen((prev) => !prev);
                      }}
                      title="Search units"
                      aria-label="Search units"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/90 hover:bg-blue-600 hover:border-blue-600 hover:text-white px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition cursor-pointer shrink-0"
                    >
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <circle cx="11" cy="11" r="8" />
                        <path d="m21 21-4.3-4.3" />
                      </svg>
                      <span>Search</span>
                    </button>
                    {unitSearchOpen && (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          value={unitSearchQuery}
                          onChange={(e) => setUnitSearchQuery(e.target.value)}
                          placeholder="Unit code or title..."
                          aria-label="Filter units"
                          className="w-36 sm:w-44 rounded-xl border border-blue-500/70 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                        />
                        {unitSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setUnitSearchQuery("")}
                            title="Clear unit search"
                            className="rounded-lg px-1.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  ${filteredUnitSelectJsx}
                </div>`;

    content = content.slice(0, unitSelect.start) + unitWrappedJsx + content.slice(unitSelect.end);

    // 2. Right side of LECTURER dropdown -> Search Lecturers
    const afterUnitPos = unitSelect.start + unitWrappedJsx.length;
    const lecLabelRel = content.slice(afterUnitPos).search(/LECTURER\s*\(/i);
    if (lecLabelRel === -1) {
      console.log(`[WARN] Could not find LECTURER label after unit select`);
      continue;
    }
    const lecSelect = findSelectBlock(content, afterUnitPos + lecLabelRel);
    if (!lecSelect) {
      console.log(`[WARN] Could not find <select> after LECTURER label`);
      continue;
    }

    const filteredLecSelectJsx = injectOptionFilter(
      lecSelect.jsx,
      "lecturerSearchQuery",
      "matchesLecturerOption"
    ).replace(/<select\b([^>]*)className=(["'`])([^"'`]*)\2/, '<select$1className=$2$3 flex-1 min-w-0$2');

    const lecWrappedJsx = `<div className="flex items-center gap-2">
                  ${filteredLecSelectJsx}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {lecturerSearchOpen && (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          value={lecturerSearchQuery}
                          onChange={(e) => setLecturerSearchQuery(e.target.value)}
                          placeholder="Name or staff ID..."
                          aria-label="Filter lecturers"
                          className="w-36 sm:w-44 rounded-xl border border-blue-500/70 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                        />
                        {lecturerSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setLecturerSearchQuery("")}
                            title="Clear lecturer search"
                            className="rounded-lg px-1.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (lecturerSearchOpen && lecturerSearchQuery) {
                          setLecturerSearchQuery("");
                        }
                        setLecturerSearchOpen((prev) => !prev);
                      }}
                      title="Search lecturers"
                      aria-label="Search lecturers"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/90 hover:bg-blue-600 hover:border-blue-600 hover:text-white px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition cursor-pointer shrink-0"
                    >
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <circle cx="11" cy="11" r="8" />
                        <path d="m21 21-4.3-4.3" />
                      </svg>
                      <span>Search</span>
                    </button>
                  </div>
                </div>`;

    content = content.slice(0, lecSelect.start) + lecWrappedJsx + content.slice(lecSelect.end);

    fs.writeFileSync(filePath, content);
    updatedTarget = true;
    console.log(`[OK] Placed left Unit Search button & right Lecturer Search button in: ${path.relative(ROOT, filePath)}`);
  }

  console.log(`\n=== Done! Cleaned ${cleanedFiles} file(s); Allocation Form updated: ${updatedTarget} ===`);
}

main();
