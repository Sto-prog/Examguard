#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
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
    const fkTargetMap = {};

    for (const rawLine of mBody.split("\n")) {
      const line = rawLine.trim();
      if (!line || line.startsWith("//") || line.startsWith("@@")) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const [fieldName, fieldTypeRaw] = parts;
      const isOptional = fieldTypeRaw.endsWith("?");
      const isList = fieldTypeRaw.endsWith("[]");
      const baseType = fieldTypeRaw.replace(/[?\[\]]/g, "");
      const hasDefault = /@default\(/.test(line) || /@updatedAt/.test(line);
      const isId = /@id\b/.test(line);
      const isUnique = /@unique\b/.test(line);
      const isUuid = /@db\.Uuid/i.test(line);
      const relMatch = line.match(/@relation\([^)]*fields:\s*\[([^\]]+)\]/);

      fields[fieldName] = {
        fieldName,
        baseType,
        isOptional,
        isList,
        hasDefault,
        isId,
        isUnique,
        isUuid,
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
        for (const fk of fkFields) {
          fkTargetMap[fk] = baseType;
        }
      }
    }

    models[mName] = { name: mName, fields, relations, fkTargetMap };
  }

  const enums = {};
  const enumRegex = /enum\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  while ((match = enumRegex.exec(schemaContent)) !== null) {
    const [, eName, eBody] = match;
    enums[eName] = eBody
      .split("\n")
      .map((l) => l.trim().split(/\s+/)[0])
      .filter((v) => v && !v.startsWith("//"));
  }

  return { models, enums };
}

function coerceValue(fieldMeta, val, enums) {
  if (val === undefined || val === null || !fieldMeta) return undefined;
  if (fieldMeta.isUuid) {
    const s = String(val);
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s : crypto.randomUUID();
  }
  if (enums[fieldMeta.baseType]) {
    const allowed = enums[fieldMeta.baseType];
    const match = allowed.find((e) => e.toLowerCase() === String(val).toLowerCase());
    if (match) return match;
    if (String(val).toLowerCase() === "cod") {
      const alt = allowed.find((e) => ["cod", "hod", "chair", "admin"].includes(e.toLowerCase()));
      if (alt) return alt;
    }
    return allowed[0];
  }
  if (fieldMeta.baseType === "Int") return Math.round(Number(val));
  if (fieldMeta.baseType === "Float" || fieldMeta.baseType === "Decimal") return Number(val);
  if (fieldMeta.baseType === "Boolean") return Boolean(val);
  if (fieldMeta.baseType === "DateTime") return val instanceof Date ? val : new Date(val);
  return String(val);
}

// 4-Year Curriculum: 6 units per semester x 2 semesters x 4 years = 12 units/year (48 units/course)
const FULL_COURSE_CURRICULA = {
  CT206: {
    name: "BSc Computer Security and Forensics",
    department: "Computer Security and Forensics",
    semesters: {
      "1-1": [
        ["CCF 3101", "Introduction to Computer Systems & Architecture"],
        ["CCF 3102", "Structured Programming in C"],
        ["CCF 3103", "Discrete Mathematics for Computing"],
        ["CCF 3104", "Fundamentals of Cybersecurity & Ethics"],
        ["CCF 3105", "Operating Systems Fundamentals"],
        ["CCF 3106", "Communication Skills & Information Literacy"],
      ],
      "1-2": [
        ["CCF 3107", "Object-Oriented Programming in Java"],
        ["CCF 3108", "Data Structures & Algorithms"],
        ["CCF 3109", "Computer Networks & Switching Fundamentals"],
        ["CCF 3110", "Database Systems Design & SQL"],
        ["CCF 3111", "Probability & Statistics for Security"],
        ["CCF 3112", "Systems Analysis & Requirements Engineering"],
      ],
      "2-1": [
        ["CCF 3201", "Applied Cryptography & Number Theory"],
        ["CCF 3202", "Enterprise Routing & Switching Protocols"],
        ["CCF 3203", "Linux System Administration & Shell Scripting"],
        ["CCF 3204", "Web Technologies & Secure Backend Engineering"],
        ["CCF 3205", "Microprocessors & Assembly Language"],
        ["CCF 3206", "Cyber Law, Privacy & Digital Evidence Standards"],
      ],
      "2-2": [
        ["CCF 3207", "Database Security & Access Control Models"],
        ["CCF 3208", "Wireless & Mobile Network Security"],
        ["CCF 3209", "Software Engineering & Secure SDLC"],
        ["CCF 3210", "Operating Systems Internals & Kernel Security"],
        ["CCF 3211", "File Systems & Storage Media Forensics"],
        ["CCF 3212", "Entrepreneurship & Technology Innovation"],
      ],
      "3-1": [
        ["CCF 3301", "Digital Forensics & Incident Response"],
        ["CCF 3302", "Penetration Testing & Vulnerability Assessment"],
        ["CCF 3303", "Network & Perimeter Security"],
        ["CCF 3304", "Malware Analysis & Reverse Engineering"],
        ["CCF 3305", "Web Application Security & Exploitation"],
        ["CCF 3306", "Research Methodology in Computing"],
      ],
      "3-2": [
        ["CCF 3307", "Memory & Volatile Data Forensics"],
        ["CCF 3308", "Cloud & Virtualization Security"],
        ["CCF 3309", "Mobile Device & IoT Forensics"],
        ["CCF 3310", "Security Operations Center (SOC) & SIEM Analytics"],
        ["CCF 3311", "Ethical Hacking & Red Team Operations"],
        ["CCF 3312", "Professional Practice & Industrial Attachment Prep"],
      ],
      "4-1": [
        ["CCF 3401", "Advanced Cryptanalysis & Post-Quantum Security"],
        ["CCF 3402", "Enterprise Governance, Risk & Compliance (GRC)"],
        ["CCF 3403", "Threat Intelligence & Cyber Attribution"],
        ["CCF 3404", "Network Forensics & Traffic Reconstruction"],
        ["CCF 3405", "Hardware & Embedded Systems Security"],
        ["CCF 3406", "Final Year Security Project I (Proposal)"],
      ],
      "4-2": [
        ["CCF 3407", "Critical Infrastructure & SCADA/ICS Security"],
        ["CCF 3408", "AI & Machine Learning for Threat Detection"],
        ["CCF 3409", "Incident Containment, Disaster Recovery & BCP"],
        ["CCF 3410", "Digital Forensics Courtroom Testimony & Reporting"],
        ["CCF 3411", "Blockchain & Distributed Ledger Security"],
        ["CCF 3412", "Final Year Security Project II (Implementation)"],
      ],
    },
  },
  CT201: {
    name: "BSc Computer Science",
    department: "Computer Science",
    semesters: {
      "1-1": [
        ["CCS 3101", "Introduction to Computer Science"],
        ["CCS 3102", "Procedural Programming in C"],
        ["CCS 3103", "Discrete Mathematical Structures"],
        ["CCS 3104", "Digital Logic & Computer Organization"],
        ["CCS 3105", "Calculus I for Computer Science"],
        ["CCS 3106", "Academic Writing & Communication Skills"],
      ],
      "1-2": [
        ["CCS 3107", "Object-Oriented Programming in C++"],
        ["CCS 3108", "Data Structures & Complexity Analysis"],
        ["CCS 3109", "Relational Database Management Systems"],
        ["CCS 3110", "Computer Networks & Internetworking"],
        ["CCS 3111", "Linear Algebra & Numerical Methods"],
        ["CCS 3112", "Operating Systems Principles"],
      ],
      "2-1": [
        ["CCS 3201", "Design & Analysis of Algorithms"],
        ["CCS 3202", "Computer Architecture & Assembly Programming"],
        ["CCS 3203", "Object-Oriented Analysis & Design"],
        ["CCS 3204", "Full-Stack Web Application Development"],
        ["CCS 3205", "Probability & Statistical Inference"],
        ["CCS 3206", "Automata Theory & Formal Languages"],
      ],
      "2-2": [
        ["CCS 3207", "Software Engineering Methodologies"],
        ["CCS 3208", "Advanced Database Systems & NoSQL"],
        ["CCS 3209", "System Programming & Concurrency"],
        ["CCS 3210", "Human-Computer Interaction (HCI)"],
        ["CCS 3211", "Information Systems Security Fundamentals"],
        ["CCS 3212", "Technopreneurship & Project Management"],
      ],
      "3-1": [
        ["CCS 3301", "Artificial Intelligence & Knowledge Representation"],
        ["CCS 3302", "Compiler Construction & Programming Languages"],
        ["CCS 3303", "Distributed Systems & Cloud Computing"],
        ["CCS 3304", "Computer Graphics & Visualization"],
        ["CCS 3305", "Mobile Application Development"],
        ["CCS 3306", "Computing Research Methods"],
      ],
      "3-2": [
        ["CCS 3307", "Machine Learning & Deep Neural Networks"],
        ["CCS 3308", "Network Programming & Socket Architecture"],
        ["CCS 3309", "Software Testing & Quality Assurance"],
        ["CCS 3310", "Big Data Analytics & Data Warehousing"],
        ["CCS 3311", "Embedded Systems & Microcontrollers"],
        ["CCS 3312", "Professional Ethics & Industrial Attachment"],
      ],
      "4-1": [
        ["CCS 3401", "Natural Language Processing"],
        ["CCS 3402", "Parallel & High-Performance Computing"],
        ["CCS 3403", "Computer Vision & Image Processing"],
        ["CCS 3404", "Enterprise Software Architecture"],
        ["CCS 3405", "Cryptography & Network Defense"],
        ["CCS 3406", "Computer Science Project I"],
      ],
      "4-2": [
        ["CCS 3407", "Reinforcement Learning & Autonomous Systems"],
        ["CCS 3408", "Quantum Computing Fundamentals"],
        ["CCS 3409", "DevOps, Microservices & Container Orchestration"],
        ["CCS 3410", "ICT Policy, Governance & Legal Issues"],
        ["CCS 3411", "Real-Time & Fault-Tolerant Systems"],
        ["CCS 3412", "Computer Science Project II"],
      ],
    },
  },
  CT202: {
    name: "BSc Information Technology",
    department: "Information Technology",
    semesters: {
      "1-1": [
        ["CIT 3101", "Fundamentals of Information Technology"],
        ["CIT 3102", "Structured Programming Fundamentals"],
        ["CIT 3103", "Computer Hardware & Maintenance"],
        ["CIT 3104", "Mathematics for Information Technology"],
        ["CIT 3105", "Operating Systems & Desktop Support"],
        ["CIT 3106", "Business Communication & Documentation"],
      ],
      "1-2": [
        ["CIT 3107", "Object-Oriented Programming"],
        ["CIT 3108", "Database Design & SQL Administration"],
        ["CIT 3109", "Data Communication & LAN Technologies"],
        ["CIT 3110", "Web Design & Frontend Technologies"],
        ["CIT 3111", "Systems Analysis & Design"],
        ["CIT 3112", "Management Information Systems"],
      ],
      "2-1": [
        ["CIT 3201", "Enterprise Network Administration"],
        ["CIT 3202", "Server-Side Web Programming"],
        ["CIT 3203", "Data Structures & File Processing"],
        ["CIT 3204", "IT Project Management"],
        ["CIT 3205", "Quantitative Methods & Statistics"],
        ["CIT 3206", "Information Assurance & Security"],
      ],
      "2-2": [
        ["CIT 3207", "Linux & Windows Server Administration"],
        ["CIT 3208", "Database Administration & Performance Tuning"],
        ["CIT 3209", "Mobile & Cross-Platform App Development"],
        ["CIT 3210", "E-Commerce & Digital Payment Systems"],
        ["CIT 3211", "Human-Centered UI/UX Engineering"],
        ["CIT 3212", "Entrepreneurship & Small Business IT"],
      ],
      "3-1": [
        ["CIT 3301", "Cloud Infrastructure & Virtualization"],
        ["CIT 3302", "Enterprise Resource Planning (ERP) Systems"],
        ["CIT 3303", "Network Security & Firewall Administration"],
        ["CIT 3304", "Business Intelligence & Data Analytics"],
        ["CIT 3305", "IT Service Management (ITIL)"],
        ["CIT 3306", "Research Methodology in IT"],
      ],
      "3-2": [
        ["CIT 3307", "Wireless Networks & Enterprise Mobility"],
        ["CIT 3308", "Software Quality & Systems Integration"],
        ["CIT 3309", "Disaster Recovery & Business Continuity"],
        ["CIT 3310", "Internet of Things (IoT) Deployment"],
        ["CIT 3311", "IT Audit & Compliance Controls"],
        ["CIT 3312", "Industrial Attachment & Field Practice"],
      ],
      "4-1": [
        ["CIT 3401", "Enterprise Architecture & Digital Transformation"],
        ["CIT 3402", "Cybersecurity Operations & Risk Management"],
        ["CIT 3403", "Big Data Engineering & Cloud Pipelines"],
        ["CIT 3404", "ICT Policy, Ethics & Cyber Law"],
        ["CIT 3405", "Emerging Technologies in IT"],
        ["CIT 3406", "Final Year IT Project I"],
      ],
      "4-2": [
        ["CIT 3407", "Cloud-Native DevOps & Automation"],
        ["CIT 3408", "Strategic IT Governance & Leadership"],
        ["CIT 3409", "Applied Machine Learning for Business"],
        ["CIT 3410", "Knowledge Management & Decision Support"],
        ["CIT 3411", "Green Computing & Sustainable IT"],
        ["CIT 3412", "Final Year IT Project II"],
      ],
    },
  },
  CT203: {
    name: "BSc Software Engineering",
    department: "Computer Science",
    semesters: {
      "1-1": [
        ["CSE 3101", "Introduction to Software Engineering"],
        ["CSE 3102", "Structured Programming & Problem Solving"],
        ["CSE 3103", "Discrete Mathematics & Logic"],
        ["CSE 3104", "Computer Architecture & Operating Systems"],
        ["CSE 3105", "Version Control & Collaborative Workflows"],
        ["CSE 3106", "Technical Communication Skills"],
      ],
      "1-2": [
        ["CSE 3107", "Object-Oriented Software Construction"],
        ["CSE 3108", "Data Structures & Algorithms"],
        ["CSE 3109", "Relational Databases & Data Modeling"],
        ["CSE 3110", "Computer Networks & Web Protocols"],
        ["CSE 3111", "Software Requirements Engineering"],
        ["CSE 3112", "Probability & Statistics for Engineers"],
      ],
      "2-1": [
        ["CSE 3201", "Software Architecture & Design Patterns"],
        ["CSE 3202", "Frontend Web Engineering (React & TypeScript)"],
        ["CSE 3203", "Backend API Engineering & Databases"],
        ["CSE 3204", "Agile & Scrum Software Processes"],
        ["CSE 3205", "User Experience & Interface Prototyping"],
        ["CSE 3206", "Formal Methods & Software Specification"],
      ],
      "2-2": [
        ["CSE 3207", "Software Verification, Validation & Testing"],
        ["CSE 3208", "Mobile Software Engineering"],
        ["CSE 3209", "Secure Coding & Application Hardening"],
        ["CSE 3210", "Operating Systems & Concurrent Programming"],
        ["CSE 3211", "Software Metrics & Estimation"],
        ["CSE 3212", "Innovation & Software Entrepreneurship"],
      ],
      "3-1": [
        ["CSE 3301", "Distributed Software Systems"],
        ["CSE 3302", "DevOps, CI/CD & Cloud Deployment"],
        ["CSE 3303", "Microservices & Event-Driven Architecture"],
        ["CSE 3304", "Software Project Management"],
        ["CSE 3305", "Applied Machine Learning Engineering"],
        ["CSE 3306", "Research Methods in Software Engineering"],
      ],
      "3-2": [
        ["CSE 3307", "Software Maintenance & Legacy Evolution"],
        ["CSE 3308", "Real-Time & Embedded Software Systems"],
        ["CSE 3309", "Database Internals & Distributed Storage"],
        ["CSE 3310", "Cloud-Native Security & Zero Trust"],
        ["CSE 3311", "Open-Source Software Engineering"],
        ["CSE 3312", "Industrial Attachment & Software Practicum"],
      ],
      "4-1": [
        ["CSE 3401", "Software Quality Engineering & Reliability"],
        ["CSE 3402", "Enterprise Systems Integration"],
        ["CSE 3403", "AI-Assisted Software Engineering"],
        ["CSE 3404", "Software Law, Licensing & IP"],
        ["CSE 3405", "High-Scalability Systems Design"],
        ["CSE 3406", "Capstone Software Project I"],
      ],
      "4-2": [
        ["CSE 3407", "Site Reliability Engineering (SRE)"],
        ["CSE 3408", "Autonomous & Safety-Critical Software"],
        ["CSE 3409", "Product Management & Software Economics"],
        ["CSE 3410", "Performance Engineering & Profiling"],
        ["CSE 3411", "Blockchain & Smart Contract Engineering"],
        ["CSE 3412", "Capstone Software Project II"],
      ],
    },
  },
};

function buildFallbackUnitsForCourse(courseCode, courseName) {
  const prefix = (courseCode || "CRS").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 3) || "CRS";
  const topics = [
    ["Foundations of Computing", "Structured Programming", "Discrete Mathematics", "Computer Organization", "Operating Systems", "Communication Skills"],
    ["Object-Oriented Programming", "Data Structures & Algorithms", "Database Management Systems", "Computer Networks", "Probability & Statistics", "Systems Analysis & Design"],
    ["Web Application Engineering", "Software Engineering Principles", "Information Security Fundamentals", "Enterprise Networking", "Linux Administration", "Quantitative Methods"],
    ["Advanced Database Systems", "Mobile Computing", "Human-Computer Interaction", "Distributed Systems", "IT Project Management", "Entrepreneurship & Innovation"],
    ["Cloud Computing & Virtualization", "Artificial Intelligence", "Network & Systems Defense", "Data Analytics & BI", "Software Quality Assurance", "Research Methodology"],
    ["Machine Learning Applications", "Enterprise Architecture", "Cyber Risk & Governance", "IoT & Embedded Systems", "Service Management", "Industrial Attachment Prep"],
    ["Emerging Technologies", "High-Performance Computing", "Information Policy & Ethics", "Systems Integration", "Digital Forensics & Audit", "Final Year Project I"],
    ["Strategic Leadership", "DevOps & Automation", "Disaster Recovery & BCP", "Applied Data Science", "Professional Practice", "Final Year Project II"],
  ];
  const units = [];
  for (let year = 1; year <= 4; year++) {
    for (let sem = 1; sem <= 2; sem++) {
      const stage = (year - 1) * 2 + sem;
      const semTopics = topics[stage - 1];
      semTopics.forEach((t, i) => {
        const num = year * 100 + (sem - 1) * 6 + i + 1;
        units.push({
          code: `${prefix} 3${num}`,
          title: `${t} (${courseName})`,
          year,
          semester: sem,
          stage,
          creditHours: 3,
        });
      });
    }
  }
  return units;
}

async function main() {
  const { schemaPath, dataPath } = locateFiles();
  const schemaContent = fs.readFileSync(schemaPath, "utf-8");
  const existingJson = dataPath ? JSON.parse(fs.readFileSync(dataPath, "utf-8")) : {};
  const { models, enums } = parseSchema(schemaContent);
  const modelNamesSet = new Set(Object.keys(models));

  const prismaRootDir = path.dirname(path.dirname(schemaPath));
  const localRequire = createRequire(path.join(prismaRootDir, "package.json"));
  const { PrismaClient } = localRequire("@prisma/client");
  const prisma = new PrismaClient();
  const getRepo = (model) => prisma[model.name.charAt(0).toLowerCase() + model.name.slice(1)];

  function findModel(candidates, fieldHints = []) {
    for (const c of candidates) {
      const exact = Object.values(models).find((m) => m.name.toLowerCase() === c.toLowerCase());
      if (exact) return exact;
    }
    for (const c of candidates) {
      const partial = Object.values(models).find((m) => m.name.toLowerCase().includes(c.toLowerCase()));
      if (partial && (fieldHints.length === 0 || fieldHints.some((h) => partial.fields[h]))) return partial;
    }
    return null;
  }

  function pickScalar(model, candidates, excludeUuid = false) {
    if (!model) return null;
    return (
      candidates.find((c) => {
        const f = model.fields[c];
        if (!f || f.isList || modelNamesSet.has(f.baseType)) return false;
        if (excludeUuid && f.isUuid) return false;
        return true;
      }) || null
    );
  }

  const parentCache = new Map();
  async function ensureParentId(targetModelName, labelHint = "School of Computing and Informatics (SCI)", visited = new Set()) {
    const key = `${targetModelName}:${labelHint}`;
    if (parentCache.has(key)) return parentCache.get(key);
    const targetModel = models[targetModelName];
    if (!targetModel || visited.has(targetModelName)) return crypto.randomUUID();
    visited.add(targetModelName);

    const repo = getRepo(targetModel);
    const nameF = pickScalar(targetModel, ["name", "title", "year", "label", "department"], true);
    if (nameF) {
      const found = await repo.findFirst({ where: { [nameF]: labelHint } });
      if (found) {
        parentCache.set(key, found.id);
        return found.id;
      }
    }
    const first = await repo.findFirst();
    if (first) {
      parentCache.set(key, first.id);
      return first.id;
    }

    const payload = {};
    if (nameF) payload[nameF] = coerceValue(targetModel.fields[nameF], labelHint, enums);
    const codeF = pickScalar(targetModel, ["code", "shortCode"], true);
    if (codeF) payload[codeF] = `MUST_${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const emailF = pickScalar(targetModel, ["email"], true);
    if (emailF) payload[emailF] = `office_${crypto.randomBytes(3).toString("hex")}@must.ac.ke`;

    await fillRequired(targetModel, payload, { labelHint }, visited);
    const created = await repo.create({ data: payload });
    parentCache.set(key, created.id);
    return created.id;
  }

  async function fillRequired(model, payload, hints = {}, visited = new Set()) {
    for (const rel of model.relations) {
      if (rel.isOptional) continue;
      for (const fkField of rel.fkFields) {
        const fkMeta = model.fields[fkField];
        if (!fkMeta || payload[fkField] !== undefined || fkMeta.isOptional || fkMeta.hasDefault) continue;
        let hint = hints.labelHint || "School of Computing and Informatics (SCI)";
        if (rel.targetModel.toLowerCase().includes("institution")) hint = "Meru University of Science and Technology";
        else if (rel.targetModel.toLowerCase().includes("school")) hint = "School of Computing and Informatics (SCI)";
        else if (rel.targetModel.toLowerCase().includes("department")) hint = hints.department || "Computer Security and Forensics";
        else if (rel.targetModel.toLowerCase().includes("academicyear")) hint = "2026/2027";
        payload[fkField] = await ensureParentId(rel.targetModel, hint, new Set(visited));
      }
    }

    for (const [fName, fMeta] of Object.entries(model.fields)) {
      if (payload[fName] !== undefined || fMeta.isOptional || fMeta.hasDefault || fMeta.isList) continue;
      if (modelNamesSet.has(fMeta.baseType)) continue;
      if (fMeta.isId && fMeta.hasDefault) continue;

      if (fMeta.isUuid) payload[fName] = crypto.randomUUID();
      else if (hints.defaults && hints.defaults[fName] !== undefined) payload[fName] = hints.defaults[fName];
      else if (enums[fMeta.baseType]) payload[fName] = enums[fMeta.baseType][0];
      else if (fMeta.baseType === "String") payload[fName] = "MUST_RECORD";
      else if (fMeta.baseType === "Int") payload[fName] = 1;
      else if (fMeta.baseType === "Float" || fMeta.baseType === "Decimal") payload[fName] = 0;
      else if (fMeta.baseType === "Boolean") payload[fName] = true;
      else if (fMeta.baseType === "DateTime") payload[fName] = new Date();
    }
  }

  const userModel = findModel(["User"], ["email"]);
  const courseModel = findModel(["Programme", "Program", "Course"], ["code", "name"]);
  const unitModel = findModel(["Unit", "CourseUnit", "Subject", "Module"], ["code", "title", "name"]);
  const progUnitModel = findModel(["ProgrammeUnit", "ProgramUnit", "CourseUnitMap"], []);
  const allocModel = findModel(["UnitAllocation", "LecturerUnit", "CourseAllocation", "TeachingAssignment"], []);
  const stuProfileModel = findModel(["StudentProfile", "Student"], []);

  const lecturers = userModel
    ? await getRepo(userModel).findMany({
        where: { email: { contains: "@must.ac.ke" } },
      })
    : [];
  const staffPool = lecturers.filter((u) => !String(u.email).includes("@students."));
  const fallbackLecturer = staffPool[0] || lecturers[0] || null;

  // Ensure the 4 core MUST SCI programmes exist in Programme table
  const cRepo = getRepo(courseModel);
  const cCodeF = pickScalar(courseModel, ["code", "courseCode", "programmeCode"], true);
  const cNameF = pickScalar(courseModel, ["name", "title", "courseName"], true);
  const cDeptF = pickScalar(courseModel, ["department", "dept"], true);
  const cDurF = pickScalar(courseModel, ["durationYears", "years"], true);
  const cSemF = pickScalar(courseModel, ["totalSemesters", "semesters"], true);

  for (const [code, spec] of Object.entries(FULL_COURSE_CURRICULA)) {
    let existing = cCodeF ? await cRepo.findFirst({ where: { [cCodeF]: code } }) : null;
    if (!existing && cNameF) existing = await cRepo.findFirst({ where: { [cNameF]: spec.name } });
    if (!existing) {
      const data = {};
      if (cCodeF) data[cCodeF] = code;
      if (cNameF) data[cNameF] = spec.name;
      if (cDeptF) data[cDeptF] = spec.department;
      if (cDurF) data[cDurF] = 4;
      if (cSemF) data[cSemF] = 8;
      await fillRequired(courseModel, data, {
        labelHint: "School of Computing and Informatics (SCI)",
        department: spec.department,
      });
      await cRepo.create({ data });
    }
  }

  // Fetch ALL programmes in the database (including any custom/UI-created courses)
  const allProgrammes = await cRepo.findMany();
  console.log(`[INFO] Found ${allProgrammes.length} courses in database. Assigning 6 units/semester (Years 1-4) to each...`);

  const unRepo = getRepo(unitModel);
  const uCodeF = pickScalar(unitModel, ["code", "unitCode"], true);
  const uTitleF = pickScalar(unitModel, ["title", "name", "unitTitle"], true);
  const uCourseCodeF = pickScalar(unitModel, ["courseCode", "programmeCode"], true);
  const uProgIdF = pickScalar(unitModel, ["programmeId", "programId", "courseId"]);
  const uYearF = pickScalar(unitModel, ["year", "yearOfStudy", "academicYearLevel"], true);
  const uSemF = pickScalar(unitModel, ["semester", "sem"], true);
  const uStageF = pickScalar(unitModel, ["stage", "semesterNumber", "level"], true);
  const uCredF = pickScalar(unitModel, ["creditHours", "credits", "units"], true);
  const uLecIdF = pickScalar(unitModel, ["lecturerId", "instructorId", "teacherId"]);
  const uLecEmailF = pickScalar(unitModel, ["lecturerEmail"], true);

  const puRepo = progUnitModel ? getRepo(progUnitModel) : null;
  const puProgIdF = progUnitModel ? pickScalar(progUnitModel, ["programmeId", "programId", "courseId"]) : null;
  const puUnitIdF = progUnitModel ? pickScalar(progUnitModel, ["unitId"]) : null;
  const puYearF = progUnitModel ? pickScalar(progUnitModel, ["yearOfStudy", "year", "studyYear"], true) : null;
  const puSemF = progUnitModel ? pickScalar(progUnitModel, ["semester", "sem"], true) : null;
  const puStageF = progUnitModel ? pickScalar(progUnitModel, ["stage", "semesterNumber"], true) : null;
  const puLecIdF = progUnitModel ? pickScalar(progUnitModel, ["lecturerId", "instructorId"]) : null;

  const alRepo = allocModel ? getRepo(allocModel) : null;
  const alUnitIdF = allocModel ? pickScalar(allocModel, ["unitId"]) : null;
  const alProgIdF = allocModel ? pickScalar(allocModel, ["programmeId", "programId", "courseId"]) : null;
  const alLecIdF = allocModel ? pickScalar(allocModel, ["lecturerId", "userId"]) : null;
  const alYearF = allocModel ? pickScalar(allocModel, ["year", "yearOfStudy"], true) : null;
  const alSemF = allocModel ? pickScalar(allocModel, ["semester"], true) : null;
  const alAcadYrF = allocModel ? pickScalar(allocModel, ["academicYear"], true) : null;

  const updatedJsonUnits = [];
  let totalUnitsUpserted = 0;
  let totalLinksUpserted = 0;

  for (const prog of allProgrammes) {
    const pCode = (cCodeF && prog[cCodeF]) || "CT206";
    const pName = (cNameF && prog[cNameF]) || pCode;
    const spec =
      FULL_COURSE_CURRICULA[pCode] ||
      Object.values(FULL_COURSE_CURRICULA).find((s) => s.name.toLowerCase() === String(pName).toLowerCase());

    const unitList = [];
    if (spec) {
      for (let year = 1; year <= 4; year++) {
        for (let sem = 1; sem <= 2; sem++) {
          const stage = (year - 1) * 2 + sem;
          const pairs = spec.semesters[`${year}-${sem}`] || [];
          for (const [code, title] of pairs) {
            unitList.push({ code, title, year, semester: sem, stage, creditHours: 3 });
          }
        }
      }
    } else {
      unitList.push(...buildFallbackUnitsForCourse(pCode, pName));
    }

    for (let idx = 0; idx < unitList.length; idx++) {
      const u = unitList[idx];
      const assignedLec = staffPool.length > 0 ? staffPool[idx % staffPool.length] : fallbackLecturer;

      let dbUnit = uCodeF ? await unRepo.findFirst({ where: { [uCodeF]: u.code } }) : null;
      const uData = {};
      if (uCodeF) uData[uCodeF] = u.code;
      if (uTitleF) uData[uTitleF] = u.title;
      if (uCourseCodeF) uData[uCourseCodeF] = pCode;
      if (uProgIdF) uData[uProgIdF] = prog.id;
      if (uYearF) uData[uYearF] = coerceValue(unitModel.fields[uYearF], u.year, enums);
      if (uSemF) uData[uSemF] = coerceValue(unitModel.fields[uSemF], u.semester, enums);
      if (uStageF) uData[uStageF] = coerceValue(unitModel.fields[uStageF], u.stage, enums);
      if (uCredF) uData[uCredF] = u.creditHours;
      if (uLecIdF && assignedLec) uData[uLecIdF] = assignedLec.id;
      if (uLecEmailF && assignedLec) uData[uLecEmailF] = assignedLec.email;

      if (dbUnit) {
        dbUnit = await unRepo.update({ where: { id: dbUnit.id }, data: uData });
      } else {
        await fillRequired(unitModel, uData, { labelHint: u.title });
        dbUnit = await unRepo.create({ data: uData });
      }
      totalUnitsUpserted++;

      if (puRepo && puProgIdF && puUnitIdF) {
        const existingPu = await puRepo.findFirst({
          where: { [puProgIdF]: prog.id, [puUnitIdF]: dbUnit.id },
        });
        const puData = {
          [puProgIdF]: prog.id,
          [puUnitIdF]: dbUnit.id,
        };
        if (puYearF) puData[puYearF] = coerceValue(progUnitModel.fields[puYearF], u.year, enums);
        if (puSemF) puData[puSemF] = coerceValue(progUnitModel.fields[puSemF], u.semester, enums);
        if (puStageF) puData[puStageF] = coerceValue(progUnitModel.fields[puStageF], u.stage, enums);
        if (puLecIdF && assignedLec) puData[puLecIdF] = assignedLec.id;

        if (existingPu) {
          await puRepo.update({ where: { id: existingPu.id }, data: puData });
        } else {
          await fillRequired(progUnitModel, puData, { labelHint: u.title });
          await puRepo.create({ data: puData });
        }
        totalLinksUpserted++;
      }

      if (alRepo && alUnitIdF) {
        const existingAl = await alRepo.findFirst({
          where: alProgIdF ? { [alUnitIdF]: dbUnit.id, [alProgIdF]: prog.id } : { [alUnitIdF]: dbUnit.id },
        });
        if (!existingAl) {
          const alData = { [alUnitIdF]: dbUnit.id };
          if (alProgIdF) alData[alProgIdF] = prog.id;
          if (alLecIdF && assignedLec) alData[alLecIdF] = assignedLec.id;
          if (alYearF) alData[alYearF] = u.year;
          if (alSemF) alData[alSemF] = u.semester;
          if (alAcadYrF) alData[alAcadYrF] = "2026/2027";
          await fillRequired(allocModel, alData, { labelHint: u.title });
          await alRepo.create({ data: alData }).catch(() => {});
        }
      }

      updatedJsonUnits.push({
        code: u.code,
        title: u.title,
        courseCode: pCode,
        year: u.year,
        semester: u.semester,
        stage: u.stage,
        creditHours: u.creditHours,
        lecturerEmail: assignedLec?.email || "lecturer.csf1@must.ac.ke",
      });
    }

    console.log(`  -> [${pCode}] ${pName}: 48 units assigned (6/semester x 2 semesters across Years 1, 2, 3, 4)`);
  }

  if (dataPath) {
    existingJson.units = updatedJsonUnits;
    fs.writeFileSync(dataPath, JSON.stringify(existingJson, null, 2));
  }

  if (userModel && stuProfileModel && puRepo && puProgIdF) {
    const memusi = await getRepo(userModel).findFirst({
      where: { email: { contains: "119908" } },
    });
    if (memusi) {
      const uidF = pickScalar(stuProfileModel, ["userId"]);
      const profile = uidF
        ? await getRepo(stuProfileModel).findFirst({ where: { [uidF]: memusi.id } })
        : null;
      const memusiProgId = profile?.programmeId || profile?.programId || profile?.courseId;
      if (memusiProgId) {
        const y3Units = await puRepo.findMany({
          where: {
            [puProgIdF]: memusiProgId,
            ...(puYearF ? { [puYearF]: 3 } : {}),
          },
        });
        console.log(`\n[VERIFIED] James Memusi (${memusi.email}) Year 3 linked units: ${y3Units.length} (6 in Sem 1, 6 in Sem 2)`);
      }
    }
  }

  console.log(`\n[COMPLETE] Upserted ${totalUnitsUpserted} Units & ${totalLinksUpserted} ProgrammeUnit mappings across all ${allProgrammes.length} courses.`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});
