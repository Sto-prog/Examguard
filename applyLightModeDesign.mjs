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

function detectThemeMechanism() {
  const codeFiles = findFiles(ROOT, [".tsx", ".jsx", ".ts", ".js"]);
  let usesDataThemeLight = false;
  let usesClassLight = false;
  let usesClassDark = false;

  for (const f of codeFiles) {
    const txt = fs.readFileSync(f, "utf-8");
    if (/data-theme["']?\s*[,=:]\s*["']light["']/.test(txt) || /dataset\.theme\s*=\s*["']light["']/.test(txt)) {
      usesDataThemeLight = true;
    }
    if (/classList\.(?:add|toggle|remove)\(\s*["']light["']/.test(txt)) {
      usesClassLight = true;
    }
    if (/classList\.(?:add|toggle|remove)\(\s*["']dark["']/.test(txt)) {
      usesClassDark = true;
    }
  }

  return { usesDataThemeLight, usesClassLight, usesClassDark };
}

function cleanAccidentalRewrites(content) {
  return content
    .replace(/\bbg-slate-50 dark:bg-slate-950\b/g, "bg-slate-950")
    .replace(/\bbg-white dark:bg-slate-900\b/g, "bg-slate-900")
    .replace(/\bbg-slate-100 dark:bg-slate-800\b/g, "bg-slate-800")
    .replace(/\bbg-slate-100\/80 dark:(bg-white\/(?:5|10))\b/g, "$1")
    .replace(/\bborder-slate-200 dark:(border-(?:slate|gray|zinc|neutral)-(?:700|800))\b/g, "$1")
    .replace(/\bborder-slate-200 dark:(border-white\/(?:5|10|15|20))\b/g, "$1")
    .replace(/\btext-slate-900 dark:(text-(?:slate|gray|zinc)-(?:100|200))\b/g, "$1")
    .replace(/\btext-slate-600 dark:(text-(?:slate|gray|zinc)-(?:300|400))\b/g, "$1")
    .replace(/\btext-slate-900 dark:text-white\b/g, "text-white");
}

const SCOPED_LIGHT_MODE_CSS = `
/* ==========================================================================
   SCOPED LIGHT / BRIGHTNESS MODE DESIGN SYSTEM (ExamGuard)
   Strictly scoped to explicit Light Mode selectors so Dark Mode is untouched.
   ========================================================================== */

:is(html.light, body.light, [data-theme="light"], .light-mode) {
  --eg-canvas: #f4f7fb;
  --eg-surface: #ffffff;
  --eg-surface-subtle: #f1f5f9;
  --eg-surface-hover: #e2e8f0;
  --eg-text-primary: #0f172a;
  --eg-text-secondary: #334155;
  --eg-text-muted: #475569;
  --eg-border: #e2e8f0;
  --eg-border-strong: #cbd5e1;
  --eg-accent: #2563eb;
  --eg-accent-hover: #1d4ed8;
  --eg-accent-soft: #eff6ff;
  --eg-accent-text: #1d4ed8;
  color-scheme: light;
}

/* Base Page & Shell Canvas in Light Mode */
:is(html.light, body.light, [data-theme="light"], .light-mode) body,
:is(html.light, body.light, [data-theme="light"], .light-mode) #root,
:is(html.light, body.light, [data-theme="light"], .light-mode) main {
  background-color: var(--eg-canvas);
  color: var(--eg-text-primary);
}

/* Top Header & Navigation (Fixes invisible white "ExamGuard" brand text) */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav) {
  background-color: rgba(255, 255, 255, 0.96) !important;
  border-color: var(--eg-border) !important;
  color: var(--eg-text-primary) !important;
}

:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav) :is(a, span, p, div, h1, h2):not([class*="bg-blue-"], [class*="bg-indigo-"], [class*="bg-primary"]) {
  color: var(--eg-text-primary);
}

:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav, aside) a span,
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav, aside) .font-bold.text-white,
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav, aside) .font-semibold.text-white {
  color: #0f172a !important;
}

/* Top Portal & Eyebrow Badges (Replaces unreadable yellow-lime on white with deep blue) */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav) [class*="text-[#"],
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav) [class*="text-lime-"],
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav) [class*="text-yellow-"] {
  color: #1e3a8a !important;
  background-color: #eff6ff !important;
  border-color: #bfdbfe !important;
}

/* Top-Right Theme Toggle Button Container */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav) button[aria-label*="theme" i],
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav) button[title*="theme" i],
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(header, nav) button[title*="mode" i] {
  background-color: #f8fafc !important;
  border: 1px solid #cbd5e1 !important;
  color: #0f172a !important;
}

/* Pitch-Black Landing & Auth Panels -> Clean Daylight Surfaces */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(
  [class*="bg-[#05"],
  [class*="bg-[#06"],
  [class*="bg-[#07"],
  [class*="bg-[#08"],
  [class*="bg-[#09"],
  [class*="bg-[#0a"],
  [class*="bg-[#0b"],
  [class*="bg-[#0c"],
  [class*="bg-[#0d"],
  [class*="bg-[#0e"],
  [class*="bg-[#0f"],
  [class*="bg-[#10"],
  [class*="bg-[#11"],
  [class*="bg-[#12"],
  [class*="bg-[#13"],
  [class*="bg-[#14"],
  [class*="bg-[#15"],
  [class*="bg-[#16"],
  [class*="bg-[#17"],
  [class*="bg-[#18"],
  [class*="bg-[#19"],
  [class*="bg-[#1a"],
  [class*="bg-slate-950"],
  [class*="bg-slate-900"],
  [class*="bg-gray-950"],
  [class*="bg-gray-900"],
  [class*="bg-zinc-950"],
  [class*="bg-zinc-900"]
) {
  background-color: #ffffff !important;
  color: var(--eg-text-primary) !important;
  border-color: var(--eg-border) !important;
}

/* Auth Showcase Left Card ("Fair exams. Clear outcomes.") Feature Boxes */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(
  [class*="bg-zinc-800"],
  [class*="bg-zinc-700"],
  [class*="bg-neutral-800"],
  [class*="bg-neutral-700"],
  [class*="bg-slate-800"],
  [class*="bg-gray-800"],
  [class*="bg-black/"]
) {
  background-color: rgba(255, 255, 255, 0.92) !important;
  color: #0f172a !important;
  border: 1px solid #cbd5e1 !important;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05) !important;
}

/* Unreadable Neon Lime / Yellow Eyebrow Text on Light Cards -> Royal Blue */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(
  [class*="text-[#c"],
  [class*="text-[#d"],
  [class*="text-[#e"],
  [class*="text-[#b"],
  [class*="text-lime-"],
  [class*="text-yellow-300"],
  [class*="text-yellow-400"]
) {
  color: #1d4ed8 !important;
}

/* "SYSTEM READY" & Status Badges */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(
  [class*="bg-[#1a1f"],
  [class*="bg-lime-"],
  [class*="bg-emerald-500/"],
  [class*="bg-green-500/"]
) {
  background-color: #dcfce7 !important;
  color: #166534 !important;
  border: 1px solid #86efac !important;
}

/* Faint Gray Subtitles ("One connected workspace...") -> Readable Slate */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(
  [class*="text-slate-300"],
  [class*="text-slate-400"],
  [class*="text-gray-300"],
  [class*="text-gray-400"],
  [class*="text-zinc-300"],
  [class*="text-zinc-400"]
) {
  color: #475569 !important;
}

/* Headings & Primary Body Copy */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(h1, h2, h3, h4, h5, h6) {
  color: #0f172a !important;
}

:is(html.light, body.light, [data-theme="light"], .light-mode) .text-white:not(
  button,
  a[class*="bg-"],
  [class*="bg-blue-"],
  [class*="bg-indigo-"],
  [class*="bg-violet-"],
  [class*="bg-purple-"],
  [class*="bg-emerald-"],
  [class*="bg-green-"],
  [class*="bg-red-"],
  [class*="bg-rose-"],
  [class*="bg-primary"]
) {
  color: #0f172a !important;
}

/* Preserve Crisp White Text Inside Primary Solid Buttons */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(button, a):is(
  [class*="bg-blue-"],
  [class*="bg-indigo-"],
  [class*="bg-violet-"],
  [class*="bg-purple-"],
  [class*="bg-emerald-"],
  [class*="bg-green-"],
  [class*="bg-red-"],
  [class*="bg-rose-"],
  [class*="bg-primary"]
) {
  color: #ffffff !important;
}

/* Form Inputs, Selects & Textareas */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is(input:not([type="checkbox"]):not([type="radio"]), select, textarea) {
  background-color: #ffffff !important;
  color: #0f172a !important;
  border: 1px solid #cbd5e1 !important;
}

:is(html.light, body.light, [data-theme="light"], .light-mode) :is(input, select, textarea)::placeholder {
  color: #64748b !important;
  opacity: 1 !important;
}

:is(html.light, body.light, [data-theme="light"], .light-mode) option {
  background-color: #ffffff !important;
  color: #0f172a !important;
}

/* Tables, Modals & Dropdown Menus */
:is(html.light, body.light, [data-theme="light"], .light-mode) :is([role="menu"], [role="listbox"], [role="dialog"]) {
  background-color: #ffffff !important;
  color: #0f172a !important;
  border: 1px solid #cbd5e1 !important;
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.12) !important;
}

:is(html.light, body.light, [data-theme="light"], .light-mode) table {
  background-color: #ffffff !important;
  color: #0f172a !important;
}

:is(html.light, body.light, [data-theme="light"], .light-mode) :is(thead, th) {
  background-color: #f1f5f9 !important;
  color: #334155 !important;
  border-color: #cbd5e1 !important;
}

:is(html.light, body.light, [data-theme="light"], .light-mode) td {
  color: #0f172a !important;
  border-color: #e2e8f0 !important;
}
`;

function main() {
  const mech = detectThemeMechanism();
  console.log("[INFO] Detected theme mechanism:", mech);

  const cssFiles = findFiles(ROOT, [".css"]);
  for (const cssPath of cssFiles) {
    let css = fs.readFileSync(cssPath, "utf-8");
    const markers = [
      "HIGH-CONTRAST LIGHT / BRIGHTNESS MODE DESIGN SYSTEM",
      "ACCESSIBLE HIGH-CONTRAST LIGHT / BRIGHTNESS MODE DESIGN SYSTEM",
      "SCOPED LIGHT / BRIGHTNESS MODE DESIGN SYSTEM (ExamGuard)",
    ];
    let changed = false;
    for (const m of markers) {
      const idx = css.indexOf(m);
      if (idx !== -1) {
        const commentStart = css.lastIndexOf("/*", idx);
        css = css.slice(0, commentStart !== -1 ? commentStart : idx).trimEnd();
        changed = true;
      }
    }

    if (/(?:index|globals|global|app|main|tailwind|style)\.css$/i.test(path.basename(cssPath))) {
      fs.writeFileSync(cssPath, `${css}\n\n${SCOPED_LIGHT_MODE_CSS.trim()}\n`);
      console.log(`[OK] Applied strictly-scoped Light Mode styles to: ${path.relative(ROOT, cssPath)}`);
    } else if (changed) {
      fs.writeFileSync(cssPath, `${css}\n`);
    }
  }

  const componentFiles = findFiles(ROOT, [".tsx", ".jsx"]);
  let restoredCount = 0;
  for (const filePath of componentFiles) {
    const orig = fs.readFileSync(filePath, "utf-8");
    const cleaned = cleanAccidentalRewrites(orig);
    if (cleaned !== orig) {
      fs.writeFileSync(filePath, cleaned);
      restoredCount++;
    }
  }
  console.log(`[OK] Restored clean theme isolation across ${restoredCount} component files.`);
  console.log("\n=== Done! Dark Mode is restored and Light Mode color/contrast issues are fixed. ===");
}

main();
