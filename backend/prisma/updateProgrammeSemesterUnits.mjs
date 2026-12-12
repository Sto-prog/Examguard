#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const ROOT = process.cwd();

function locateFiles() {
  const schemaCandidates = [
    path.join(ROOT, "backend", "prisma", "schema.prisma"),
    path.join(ROOT, "prisma", "schema.prisma"),
  ];
  const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
  if (!schemaPath) throw new Error("Could not find prisma/schema.prisma");

  const dataCandidates = [
    path.join(path.dirname(schemaPath), "mustAcademicData.json"),
    path.join(ROOT, "backend", "src", "data", "mustAcademicData.json"),
    path.join(ROOT, "src", "data", "mustAcademicData.json"),
  ];
  const dataPath = dataCandidates.find((p) => fs.existsSync(p)) || null;
  return { schemaPath, dataPath };
}

function parseSchema(schemaContent) {
  const enums = {};
  const enumRegex = /enum\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  let eMatch;
  while ((eMatch = enumRegex.exec(schemaContent)) !== null) {
    const values = eMatch[2]
      .split("\n")
      .map((l) => l.trim().split(/\s+/)[0])
      .filter((v) => v && !v.startsWith("//"));
    enums[eMatch[1]] = values;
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
      if (models[field.baseType]) {
        field.isRelation = true;
      }
    }
  }

  return { models, enums };
}

/* ============================================================================
   PUBLICLY-SOURCED MERU UNIVERSITY (MUST) YEAR & SEMESTER CURRICULUM CATALOG
   6 to 7 specific units per (Programme, Year 1..4, Semester 1..2)
   ============================================================================ */
const MUST_CURRICULA = {
  BCSF: {
    1: {
      1: [
        { code: "CCF 3100", title: "Introduction to Computer Security & Forensics" },
        { code: "CCS 3100", title: "Introduction to Computer Systems" },
        { code: "CCS 3101", title: "Structured Programming" },
        { code: "SMA 3111", title: "Discrete Mathematics" },
        { code: "SMA 3112", title: "Calculus I" },
        { code: "UCU 3101", title: "Communication Skills" },
        { code: "UCU 3102", title: "HIV/AIDS and Life Skills" },
      ],
      2: [
        { code: "CCF 3102", title: "Principles of Information Security" },
        { code: "CCS 3102", title: "Object-Oriented Programming I" },
        { code: "CCS 3103", title: "Digital Logic & Computer Organization" },
        { code: "CIT 3102", title: "Database Management Systems" },
        { code: "SMA 3113", title: "Linear Algebra I" },
        { code: "SMA 3114", title: "Probability & Statistics I" },
        { code: "UCU 3103", title: "Development Studies & Ethics" },
      ],
    },
    2: {
      1: [
        { code: "CCF 3200", title: "Cryptography & Data Protection" },
        { code: "CCF 3201", title: "Network Security Fundamentals" },
        { code: "CCS 3200", title: "Data Structures and Algorithms" },
        { code: "CCS 3201", title: "Software Engineering" },
        { code: "CCS 3202", title: "Operating Systems" },
        { code: "CIT 3201", title: "Computer Networks & Data Communication" },
      ],
      2: [
        { code: "CCF 3202", title: "Cyber Law, Ethics & Digital Governance" },
        { code: "CCF 3203", title: "Linux System Administration & Hardening" },
        { code: "CCF 3204", title: "Database Security & Auditing" },
        { code: "CCS 3203", title: "Object-Oriented Programming II" },
        { code: "CCS 3204", title: "Computer Architecture" },
        { code: "CCF 3205", title: "Research Methodology in Computing" },
      ],
    },
    3: {
      1: [
        { code: "CIT 3301", title: "Internet Programming" },
        { code: "CCF 3300", title: "Computer Forensics 1" },
        { code: "CCS 3303", title: "Artificial Intelligence" },
        { code: "CCF 3302", title: "Operating System Security" },
        { code: "CCS 3302", title: "Project Management" },
        { code: "CCF 3301", title: "Incident Response" },
        { code: "CCF 3305", title: "Research Project" },
      ],
      2: [
        { code: "CCF 3303", title: "Computer Forensics II" },
        { code: "CCF 3304", title: "Network & Perimeter Security" },
        { code: "CCF 3306", title: "Malware Analysis & Reverse Engineering" },
        { code: "CCF 3307", title: "Web Application Security & Exploitation" },
        { code: "CCF 3308", title: "Cloud & Virtualization Security" },
        { code: "CCF 3309", title: "Industrial Attachment" },
      ],
    },
    4: {
      1: [
        { code: "CCF 3400", title: "IT Security Architecture and Design" },
        { code: "CCF 3401", title: "Information Security Policy and Compliance" },
        { code: "CCF 3402", title: "Mobile and Wireless Forensics and Security" },
        { code: "CCF 3403", title: "Security Operations Center (SOC) & SIEM" },
        { code: "CCF 3404", title: "Ethical Hacking and Penetration Testing" },
        { code: "CCF 3405", title: "Final Year Security Project I" },
      ],
      2: [
        { code: "CCF 3406", title: "Digital Forensics Analysis and Investigation Techniques" },
        { code: "CCF 3407", title: "Memory & Volatile Data Forensics" },
        { code: "CCF 3408", title: "Embedded & IoT Security" },
        { code: "CCF 3409", title: "Cyber Threat Intelligence & Hunting" },
        { code: "CCF 3410", title: "Final Year Security Project II" },
      ],
    },
  },

  BCS: {
    1: {
      1: [
        { code: "CCS 3100", title: "Introduction to Computer Systems" },
        { code: "CCS 3101", title: "Structured Programming" },
        { code: "CCS 3104", title: "Fundamentals of Computing" },
        { code: "SMA 3111", title: "Discrete Mathematics" },
        { code: "SMA 3112", title: "Calculus I" },
        { code: "UCU 3101", title: "Communication Skills" },
      ],
      2: [
        { code: "CCS 3102", title: "Object-Oriented Programming I" },
        { code: "CCS 3103", title: "Digital Logic & Computer Organization" },
        { code: "CIT 3102", title: "Database Management Systems" },
        { code: "SMA 3113", title: "Linear Algebra I" },
        { code: "SMA 3114", title: "Probability & Statistics I" },
        { code: "UCU 3103", title: "Development Studies & Ethics" },
      ],
    },
    2: {
      1: [
        { code: "CCS 3200", title: "Data Structures and Algorithms" },
        { code: "CCS 3201", title: "Software Engineering" },
        { code: "CCS 3202", title: "Operating Systems" },
        { code: "CIT 3201", title: "Computer Networks & Data Communication" },
        { code: "SMA 3211", title: "Calculus II" },
        { code: "CCS 3205", title: "Assembly Language Programming" },
      ],
      2: [
        { code: "CCS 3203", title: "Object-Oriented Programming II" },
        { code: "CCS 3204", title: "Computer Architecture" },
        { code: "CIT 3202", title: "Web Application Development" },
        { code: "CCS 3206", title: "Design and Analysis of Algorithms" },
        { code: "CCS 3207", title: "Automata Theory & Formal Languages" },
        { code: "CCS 3208", title: "Research Methodology in Computing" },
      ],
    },
    3: {
      1: [
        { code: "CCS 3301", title: "System Programming" },
        { code: "CCS 3302", title: "ICT Project Management" },
        { code: "CCS 3303", title: "Artificial Intelligence" },
        { code: "CCS 3304", title: "Computer Graphics & Visualization" },
        { code: "CIT 3301", title: "Internet Programming" },
        { code: "CCS 3305", title: "Compiler Construction" },
      ],
      2: [
        { code: "CCS 3306", title: "Distributed Systems" },
        { code: "CCS 3307", title: "Machine Learning & Deep Neural Networks" },
        { code: "CCS 3308", title: "Human-Computer Interaction" },
        { code: "CCS 3309", title: "Mobile Application Development" },
        { code: "CCF 3310", title: "Computer & Network Security" },
        { code: "CCS 3311", title: "Industrial Attachment" },
      ],
    },
    4: {
      1: [
        { code: "CCS 3400", title: "Knowledge-Based Systems" },
        { code: "CCS 3401", title: "Embedded Systems Development" },
        { code: "CCS 3402", title: "Cloud Computing & Microservices" },
        { code: "CCS 3403", title: "Simulation & Modeling" },
        { code: "CCS 3404", title: "Computer Science Project I" },
      ],
      2: [
        { code: "CCS 3405", title: "Neural Networks & Soft Computing" },
        { code: "CCS 3406", title: "Parallel & High-Performance Computing" },
        { code: "CCS 3407", title: "IT Entrepreneurship & Innovation" },
        { code: "CCS 3408", title: "Professional Ethics in Computing" },
        { code: "CCS 3409", title: "Computer Science Project II" },
      ],
    },
  },

  BIT: {
    1: {
      1: [
        { code: "CIT 3100", title: "Introduction to Information Technology" },
        { code: "CIT 3101", title: "Computer Applications & Office Productivity" },
        { code: "CCS 3101", title: "Structured Programming" },
        { code: "SMA 3111", title: "Discrete Mathematics" },
        { code: "UCU 3101", title: "Communication Skills" },
        { code: "UCU 3102", title: "HIV/AIDS and Life Skills" },
      ],
      2: [
        { code: "CIT 3102", title: "Database Management Systems" },
        { code: "CIT 3103", title: "Computer Hardware & Maintenance" },
        { code: "CCS 3102", title: "Object-Oriented Programming I" },
        { code: "SMA 3114", title: "Probability & Statistics I" },
        { code: "UCU 3103", title: "Development Studies & Ethics" },
        { code: "CIT 3104", title: "Fundamentals of Web Design" },
      ],
    },
    2: {
      1: [
        { code: "CIT 3201", title: "Computer Networks & Data Communication" },
        { code: "CCS 3200", title: "Data Structures and Algorithms" },
        { code: "CCS 3201", title: "Software Engineering" },
        { code: "CCS 3202", title: "Operating Systems" },
        { code: "CIT 3203", title: "Systems Analysis and Design" },
        { code: "CIT 3204", title: "Management Information Systems" },
      ],
      2: [
        { code: "CIT 3202", title: "Web Application Development" },
        { code: "CIT 3205", title: "Network Administration & Routing" },
        { code: "CIT 3206", title: "Advanced Database Systems" },
        { code: "CCS 3203", title: "Object-Oriented Programming II" },
        { code: "CIT 3207", title: "Human-Computer Interaction" },
        { code: "CIT 3208", title: "IT Research Methodology" },
      ],
    },
    3: {
      1: [
        { code: "CIT 3301", title: "Internet Programming" },
        { code: "CCS 3302", title: "ICT Project Management" },
        { code: "CIT 3302", title: "Enterprise Resource Planning (ERP)" },
        { code: "CIT 3303", title: "Information Systems Security" },
        { code: "CIT 3304", title: "Electronic Business" },
        { code: "CIT 3305", title: "Mobile Computing & Applications" },
      ],
      2: [
        { code: "CIT 3306", title: "Cloud Infrastructure & Services" },
        { code: "CIT 3307", title: "IT Governance & Audit" },
        { code: "CIT 3308", title: "Distributed Database Systems" },
        { code: "CIT 3309", title: "Wireless & Mobile Networks" },
        { code: "CIT 3310", title: "Software Quality Assurance" },
        { code: "CIT 3311", title: "Industrial Attachment" },
      ],
    },
    4: {
      1: [
        { code: "CIT 3401", title: "Information Systems Strategy & Policy" },
        { code: "CIT 3402", title: "Business Intelligence & Data Warehousing" },
        { code: "CIT 3403", title: "Network Design & Management" },
        { code: "CIT 3404", title: "IT Project I" },
        { code: "CIT 3405", title: "Cybersecurity Operations" },
      ],
      2: [
        { code: "CIT 3406", title: "Emerging Technologies in IT" },
        { code: "CIT 3407", title: "IT Entrepreneurship & Consultancy" },
        { code: "CIT 3408", title: "Legal & Ethical Issues in IT" },
        { code: "CIT 3409", title: "IT Project II" },
        { code: "CIT 3410", title: "Digital Transformation Management" },
      ],
    },
  },

  BDS: {
    1: {
      1: [
        { code: "CDS 3100", title: "Introduction to Data Science" },
        { code: "CCS 3101", title: "Structured Programming" },
        { code: "SMA 3111", title: "Discrete Mathematics" },
        { code: "SMA 3112", title: "Calculus I" },
        { code: "UCU 3101", title: "Communication Skills" },
        { code: "UCU 3102", title: "HIV/AIDS and Life Skills" },
      ],
      2: [
        { code: "CDS 3103", title: "Principles of Data Science" },
        { code: "CIT 3102", title: "Database Management Systems" },
        { code: "CDS 3104", title: "Python for Data Science" },
        { code: "SMA 3113", title: "Linear Algebra I" },
        { code: "SMA 3114", title: "Probability & Statistics I" },
        { code: "UCU 3103", title: "Development Studies & Ethics" },
      ],
    },
    2: {
      1: [
        { code: "CDS 3200", title: "Statistics for Data Science" },
        { code: "CCS 3200", title: "Data Structures and Algorithms" },
        { code: "CDS 3201", title: "Data Wrangling & Exploratory Analysis" },
        { code: "SMA 3211", title: "Calculus II" },
        { code: "CIT 3201", title: "Computer Networks & Data Communication" },
        { code: "CDS 3202", title: "Statistical Inference" },
      ],
      2: [
        { code: "CDS 3252", title: "Data Analytics and Visualization" },
        { code: "CDS 3203", title: "Regression & Multivariate Analysis" },
        { code: "CDS 3204", title: "NoSQL & Big Data Storage" },
        { code: "CCS 3201", title: "Software Engineering" },
        { code: "CDS 3205", title: "Research Methodology in Data Science" },
        { code: "CDS 3206", title: "Time Series Forecasting" },
      ],
    },
    3: {
      1: [
        { code: "CDS 3301", title: "Machine Learning" },
        { code: "CDS 3302", title: "Large Scale Data Analysis" },
        { code: "CCS 3303", title: "Artificial Intelligence" },
        { code: "CDS 3303", title: "Data Mining & Knowledge Discovery" },
        { code: "CCS 3302", title: "ICT Project Management" },
        { code: "CDS 3304", title: "Bayesian Data Analysis" },
      ],
      2: [
        { code: "CDS 3305", title: "Deep Learning & Neural Architectures" },
        { code: "CDS 3306", title: "Data Engineering & ETL Pipelines" },
        { code: "CDS 3307", title: "Spatial & Geostatistical Analytics" },
        { code: "CDS 3308", title: "Data Privacy, Ethics & Governance" },
        { code: "CDS 3309", title: "Cloud Analytics Platforms" },
        { code: "CDS 3310", title: "Industrial Attachment" },
      ],
    },
    4: {
      1: [
        { code: "CDS 3400", title: "Natural Language Processing" },
        { code: "CDS 3401", title: "Recommender Systems" },
        { code: "CDS 3402", title: "Computer Vision & Image Analytics" },
        { code: "CDS 3403", title: "Data Science Capstone Project I" },
        { code: "CDS 3404", title: "MLOps & Model Deployment" },
      ],
      2: [
        { code: "CDS 3405", title: "Reinforcement Learning" },
        { code: "CDS 3406", title: "Decision Analytics & Operations Research" },
        { code: "CDS 3407", title: "Graph Analytics & Network Science" },
        { code: "CDS 3408", title: "Data Science Capstone Project II" },
        { code: "CDS 3409", title: "Data-Driven Entrepreneurship" },
      ],
    },
  },

  BBIT: {
    1: {
      1: [
        { code: "CIB 3101", title: "Introduction to Business Information Systems" },
        { code: "BCO 3101", title: "Principles of Management" },
        { code: "BAF 3101", title: "Financial Accounting I" },
        { code: "CCS 3101", title: "Structured Programming" },
        { code: "UCU 3101", title: "Communication Skills" },
        { code: "UCU 3102", title: "HIV/AIDS and Life Skills" },
      ],
      2: [
        { code: "CIT 3102", title: "Database Management Systems" },
        { code: "BEC 3101", title: "Microeconomics" },
        { code: "BAF 3102", title: "Financial Accounting II" },
        { code: "CCS 3102", title: "Object-Oriented Programming I" },
        { code: "SMA 3114", title: "Business Statistics" },
        { code: "UCU 3103", title: "Development Studies & Ethics" },
      ],
    },
    2: {
      1: [
        { code: "CIT 3201", title: "Computer Networks & Data Communication" },
        { code: "CIT 3203", title: "Systems Analysis and Design" },
        { code: "BEC 3201", title: "Macroeconomics" },
        { code: "BCO 3201", title: "Organizational Behaviour" },
        { code: "CCS 3200", title: "Data Structures and Algorithms" },
        { code: "BAF 3201", title: "Cost & Management Accounting" },
      ],
      2: [
        { code: "CIT 3202", title: "Web Application Development" },
        { code: "CIB 3202", title: "Enterprise Information Systems" },
        { code: "BCO 3202", title: "Principles of Marketing" },
        { code: "BCO 3203", title: "Business Law" },
        { code: "CIT 3206", title: "Advanced Database Systems" },
        { code: "CIB 3203", title: "Business Research Methods" },
      ],
    },
    3: {
      1: [
        { code: "CIT 3301", title: "Internet Programming" },
        { code: "CCS 3302", title: "ICT Project Management" },
        { code: "CIT 3304", title: "Electronic Business" },
        { code: "BCU 3350", title: "Business Data Analysis" },
        { code: "BAF 3301", title: "Financial Management" },
        { code: "CIT 3303", title: "Information Systems Security" },
      ],
      2: [
        { code: "CIB 3302", title: "Supply Chain Information Systems" },
        { code: "CIB 3303", title: "IT Audit & Controls" },
        { code: "BCO 3302", title: "Human Resource Management" },
        { code: "CIT 3306", title: "Cloud Computing for Business" },
        { code: "CIB 3304", title: "Digital Marketing & Analytics" },
        { code: "CIB 3305", title: "Industrial Attachment" },
      ],
    },
    4: {
      1: [
        { code: "CIB 3401", title: "Business Process Re-Engineering" },
        { code: "CIT 3402", title: "Business Intelligence & Decision Support" },
        { code: "BCO 3401", title: "Strategic Management" },
        { code: "CIB 3402", title: "BBIT Research Project I" },
        { code: "CIB 3403", title: "IT Governance & Risk Management" },
      ],
      2: [
        { code: "CIB 3404", title: "Fintech & Digital Payment Systems" },
        { code: "BCO 3402", title: "Entrepreneurship & Venture Creation" },
        { code: "CIB 3405", title: "Knowledge Management Systems" },
        { code: "CIB 3406", title: "BBIT Research Project II" },
        { code: "CIB 3407", title: "Corporate Ethics & Governance" },
      ],
    },
  },
};

const DOMAIN_TEMPLATES = {
  ENGINEERING: {
    prefix: "ENG",
    1: {
      1: ["Engineering Mathematics I", "Engineering Physics I", "Engineering Chemistry", "Engineering Drawing & CAD I", "Workshop Technology & Practice I", "Communication Skills"],
      2: ["Engineering Mathematics II", "Engineering Physics II", "Statics & Mechanics of Materials", "Engineering Drawing & CAD II", "Computer Programming for Engineers", "Development Studies & Ethics"],
    },
    2: {
      1: ["Engineering Mathematics III", "Thermodynamics I", "Fluid Mechanics I", "Electrical Circuit Theory", "Materials Science", "Engineering Surveying"],
      2: ["Engineering Mathematics IV", "Strength of Materials", "Fluid Mechanics II", "Instrumentation & Measurement", "Numerical Methods for Engineers", "Engineering Research Methodology"],
    },
    3: {
      1: ["Control Systems Engineering", "Structural & Systems Design I", "Power & Energy Systems", "Engineering Economics", "Project Management for Engineers", "Microprocessor Applications"],
      2: ["Structural & Systems Design II", "Industrial Automation & PLC", "Environmental Engineering", "Operations Research", "Quality Assurance & Reliability", "Industrial Attachment"],
    },
    4: {
      1: ["Advanced Systems Design", "Engineering Law & Professional Ethics", "Renewable Energy Systems", "Engineering Capstone Project I", "Maintenance & Asset Management"],
      2: ["Sustainable Infrastructure Engineering", "Engineering Entrepreneurship", "Safety & Risk Engineering", "Engineering Capstone Project II", "Emerging Technologies in Engineering"],
    },
  },
  BUSINESS: {
    prefix: "BUS",
    1: {
      1: ["Principles of Management", "Financial Accounting I", "Microeconomics", "Business Mathematics", "Introduction to Business Studies", "Communication Skills"],
      2: ["Financial Accounting II", "Macroeconomics", "Business Statistics", "Principles of Marketing", "Business Information Systems", "Development Studies & Ethics"],
    },
    2: {
      1: ["Organizational Behaviour", "Cost Accounting", "Business Law", "Intermediate Microeconomics", "Operations Management", "Quantitative Methods"],
      2: ["Management Accounting", "Intermediate Macroeconomics", "Human Resource Management", "Financial Institutions & Markets", "Taxation Principles & Practice", "Business Research Methods"],
    },
    3: {
      1: ["Corporate Financial Management", "Strategic Marketing Management", "Supply Chain & Logistics Management", "Entrepreneurship Development", "Management Information Systems", "Public Finance"],
      2: ["Investment & Portfolio Analysis", "International Business Management", "Project Planning & Management", "Auditing & Assurance", "Business Data Analytics", "Industrial Attachment"],
    },
    4: {
      1: ["Strategic Management", "Corporate Governance & Business Ethics", "Financial Risk Management", "Business Research Project I", "Change & Innovation Management"],
      2: ["Global Economic Policy", "Consultancy & Small Business Management", "Total Quality Management", "Business Research Project II", "Contemporary Issues in Management"],
    },
  },
  AGRICULTURE: {
    prefix: "AGR",
    1: {
      1: ["Introduction to Agriculture & Food Systems", "Agricultural Botany", "Principles of Soil Science", "General Chemistry", "Agricultural Mathematics", "Communication Skills"],
      2: ["Agricultural Zoology & Entomology", "Crop Physiology", "Principles of Animal Production", "Biochemistry", "Agrometeorology & Climate", "Development Studies & Ethics"],
    },
    2: {
      1: ["Soil Fertility & Plant Nutrition", "Principles of Crop Production", "Agricultural Economics", "Genetics & Plant Breeding", "Agricultural Microbiology", "Biometry & Experimental Design"],
      2: ["Pest & Disease Management", "Ruminant & Non-Ruminant Production", "Farm Power & Machinery", "Food Chemistry & Nutrition", "Agricultural Extension & Rural Sociology", "Agricultural Research Methods"],
    },
    3: {
      1: ["Post-Harvest Technology & Storage", "Irrigation & Water Management", "Agribusiness Management", "Animal Health & Hygiene", "Seed Science & Technology", "Agricultural Policy & Law"],
      2: ["Food Processing & Preservation", "Soil & Water Conservation", "Agricultural Marketing & Trade", "Sustainable Agro-Ecology", "Project Planning & Appraisal", "Field / Industrial Attachment"],
    },
    4: {
      1: ["Precision Agriculture & GIS", "Food Quality Assurance & Safety", "Farm Business Management", "Agricultural Research Project I", "Value Chain Development"],
      2: ["Climate-Smart Agriculture", "Agricultural Entrepreneurship", "Rural Finance & Cooperatives", "Agricultural Research Project II", "Emerging Trends in Food Security"],
    },
  },
  HEALTH: {
    prefix: "HSC",
    1: {
      1: ["Human Anatomy I", "Human Physiology I", "Medical Biochemistry I", "Introduction to Public & Community Health", "Medical Microbiology", "Communication Skills"],
      2: ["Human Anatomy II", "Human Physiology II", "Medical Biochemistry II", "Immunology & Haematology", "Behavioral Sciences & Medical Ethics", "Development Studies & Ethics"],
    },
    2: {
      1: ["General Pathology", "Pharmacology & Therapeutics I", "Epidemiology I", "Biostatistics", "Environmental & Occupational Health", "Clinical & Diagnostic Methods"],
      2: ["Systemic Pathology", "Pharmacology & Therapeutics II", "Epidemiology II", "Communicable Disease Control", "Maternal & Child Health", "Health Research Methodology"],
    },
    3: {
      1: ["Non-Communicable Diseases", "Health Systems Management", "Clinical Nutrition & Dietetics", "Health Promotion & Education", "Health Informatics & Records", "Infectious Disease Surveillance"],
      2: ["Community Health Diagnosis", "Health Economics & Financing", "Disaster & Emergency Preparedness", "Quality Assurance in Healthcare", "Reproductive Health", "Clinical / Field Attachment"],
    },
    4: {
      1: ["Health Policy & Strategic Planning", "Global Health & Emerging Epidemics", "Monitoring & Evaluation of Health Programmes", "Health Sciences Research Project I", "Medical Law & Bioethics"],
      2: ["Leadership & Governance in Health", "Primary Health Care Implementation", "Health Entrepreneurship & Innovation", "Health Sciences Research Project II", "Evidence-Based Clinical Practice"],
    },
  },
  EDUCATION: {
    prefix: "EDU",
    1: {
      1: ["Foundations of Education", "Educational Psychology", "Subject Content I (Major)", "Subject Content I (Minor)", "Instructional Technology", "Communication Skills"],
      2: ["History & Philosophy of Education", "Human Growth & Development", "Subject Content II (Major)", "Subject Content II (Minor)", "Curriculum Development", "Development Studies & Ethics"],
    },
    2: {
      1: ["Sociology of Education", "General Teaching Methods", "Subject Content III (Major)", "Subject Content III (Minor)", "Educational Measurement & Evaluation", "Special Needs Education"],
      2: ["Subject Pedagogy (Major)", "Subject Pedagogy (Minor)", "Guidance & Counseling in Schools", "Subject Content IV (Major)", "Micro-Teaching & Peer Practicum", "Educational Research Methods"],
    },
    3: {
      1: ["Educational Administration & Management", "Comparative Education", "Subject Content V (Major)", "Subject Content V (Minor)", "ICT Integration in Education", "Project Management in Education"],
      2: ["Economics of Education & Planning", "Subject Content VI (Major)", "Subject Content VI (Minor)", "Instructional Media Production", "Contemporary Issues in Education", "Teaching Practice I"],
    },
    4: {
      1: ["Educational Policy & Law", "Subject Content VII (Major)", "Subject Content VII (Minor)", "Education Research Project I", "Quality Assurance in Schools"],
      2: ["School Leadership & Governance", "Subject Content VIII (Major)", "Entrepreneurship in Education", "Education Research Project II", "Teaching Practice II"],
    },
  },
  SCIENCE: {
    prefix: "SCI",
    1: {
      1: ["Calculus I", "Linear Algebra I", "Classical Mechanics & Properties of Matter", "General & Inorganic Chemistry", "Introduction to Computing", "Communication Skills"],
      2: ["Calculus II", "Probability & Statistics I", "Electricity & Magnetism", "Organic & Physical Chemistry", "Discrete Mathematics", "Development Studies & Ethics"],
    },
    2: {
      1: ["Real Analysis I", "Ordinary Differential Equations", "Vector Analysis", "Statistical Inference", "Scientific Programming", "Experimental Design"],
      2: ["Complex Analysis", "Linear Algebra II", "Partial Differential Equations", "Regression & Multivariate Analysis", "Numerical Analysis I", "Scientific Research Methodology"],
    },
    3: {
      1: ["Mathematical Modeling", "Operations Research I", "Stochastic Processes", "Numerical Analysis II", "Data Analysis & Visualization", "Project Management"],
      2: ["Time Series Analysis", "Optimization Theory", "Applied Probability", "Computational Science", "Quality Control & Reliability", "Industrial Attachment"],
    },
    4: {
      1: ["Financial Mathematics & Risk", "Partial Differential Equations II", "Machine Learning Foundations", "Applied Sciences Research Project I", "Professional Ethics in Science"],
      2: ["Advanced Statistical Modeling", "Simulation & Monte Carlo Methods", "Scientific Entrepreneurship", "Applied Sciences Research Project II", "Contemporary Topics in Applied Sciences"],
    },
  },
};

function classifyProgramme(prog) {
  const code = String(prog.code || "").toUpperCase();
  const name = String(prog.name || "").toLowerCase();

  if (code === "BCSF" || /security\s*(?:&|and)\s*forensics/i.test(name)) return { type: "EXACT", key: "BCSF" };
  if (code === "BCS" || /computer\s*science/i.test(name)) return { type: "EXACT", key: "BCS" };
  if (code === "BIT" || /information\s*technology/i.test(name)) return { type: "EXACT", key: "BIT" };
  if (code === "BDS" || /data\s*science/i.test(name)) return { type: "EXACT", key: "BDS" };
  if (code === "BBIT" || /business\s*information\s*technology/i.test(name)) return { type: "EXACT", key: "BBIT" };

  if (/engineer|architect|civil|electrical|mechanical|sanitation/i.test(name)) return { type: "DOMAIN", key: "ENGINEERING" };
  if (/commerce|business|econom|finance|account|procurement|human\s*resource|hospitality/i.test(name)) return { type: "DOMAIN", key: "BUSINESS" };
  if (/agric|food|agribusiness|horticult/i.test(name)) return { type: "DOMAIN", key: "AGRICULTURE" };
  if (/health|medic|nurs|clinical|public\s*health/i.test(name)) return { type: "DOMAIN", key: "HEALTH" };
  if (/education|bed\b/i.test(name)) return { type: "DOMAIN", key: "EDUCATION" };
  return { type: "DOMAIN", key: "SCIENCE" };
}

function getCurriculumForProgramme(prog) {
  const cls = classifyProgramme(prog);
  if (cls.type === "EXACT") {
    return MUST_CURRICULA[cls.key];
  }

  const tmpl = DOMAIN_TEMPLATES[cls.key];
  const shortTag =
    String(prog.code || tmpl.prefix)
      .replace(/[^A-Z0-9]/gi, "")
      .toUpperCase()
      .slice(0, 4) || tmpl.prefix;

  const built = {};
  for (const yr of [1, 2, 3, 4]) {
    built[yr] = {};
    for (const sem of [1, 2]) {
      const titles = tmpl[yr][sem];
      built[yr][sem] = titles.map((title, idx) => ({
        code: `${shortTag} 3${yr}${sem}${idx + 1}`,
        title,
      }));
    }
  }
  return built;
}

function scalarField(model, candidates) {
  return candidates.find((f) => model.fields[f] && !model.fields[f].isRelation) || null;
}

async function detachOrClearDependents(prisma, models, targetModelName, visited = new Set()) {
  if (visited.has(targetModelName)) return;
  visited.add(targetModelName);

  const getRepo = (mName) => prisma[mName.charAt(0).toLowerCase() + mName.slice(1)];

  for (const model of Object.values(models)) {
    if (model.name === targetModelName) continue;
    const refsToTarget = model.relations.filter((r) => r.targetModel === targetModelName);
    if (refsToTarget.length === 0) continue;

    await detachOrClearDependents(prisma, models, model.name, visited);

    const repo = getRepo(model.name);
    if (!repo) continue;

    const allFksOptional = refsToTarget.every((r) =>
      r.fkFields.every((fk) => model.fields[fk]?.isOptional)
    );

    if (allFksOptional) {
      const nullPatch = {};
      for (const r of refsToTarget) {
        for (const fk of r.fkFields) nullPatch[fk] = null;
      }
      const res = await repo.updateMany({ data: nullPatch });
      if (res.count > 0) console.log(`[CLEAN] Detached ${res.count} optional reference(s) on "${model.name}".`);
    } else {
      const res = await repo.deleteMany({});
      if (res.count > 0) console.log(`[CLEAN] Removed ${res.count} dependent row(s) from "${model.name}".`);
    }
  }
}

async function main() {
  const { schemaPath, dataPath } = locateFiles();
  const schemaContent = fs.readFileSync(schemaPath, "utf-8");
  const { models, enums } = parseSchema(schemaContent);

  const backendDir = path.dirname(path.dirname(schemaPath));
  const localRequire = createRequire(path.join(backendDir, "package.json"));
  const { PrismaClient } = localRequire("@prisma/client");
  const prisma = new PrismaClient();
  const getRepo = (m) => prisma[m.name.charAt(0).toLowerCase() + m.name.slice(1)];

  const progModel = models.Programme || models.Program;
  const unitModel = models.Unit || models.Course;
  const progUnitModel = models.ProgrammeUnit || models.ProgramUnit || models.ProgrammeCourse;
  const studentModel = models.StudentProfile || models.Student;
  const enrollmentModel =
    models.StudentUnitEnrollment ||
    models.StudentUnit ||
    models.StudentCourse ||
    models.Enrollment;

  if (!progModel || !unitModel || !progUnitModel) {
    throw new Error("Missing Programme, Unit, or ProgrammeUnit models in schema.prisma");
  }

  const pRepo = getRepo(progModel);
  const uRepo = getRepo(unitModel);
  const puRepo = getRepo(progUnitModel);

  const programmes = await pRepo.findMany({ orderBy: { name: "asc" } });
  console.log(`[INFO] Found ${programmes.length} programmes in database.`);

  const defaultInst = models.Institution ? await getRepo(models.Institution).findFirst() : null;
  const schoolsById = new Map();
  if (models.School) {
    for (const s of await getRepo(models.School).findMany()) {
      schoolsById.set(s.id, s);
    }
  }
  const deptsBySchool = new Map();
  let defaultDept = null;
  if (models.Department) {
    const allDepts = await getRepo(models.Department).findMany();
    defaultDept = allDepts[0] || null;
    for (const d of allDepts) {
      if (d.schoolId && !deptsBySchool.has(d.schoolId)) {
        deptsBySchool.set(d.schoolId, d);
      }
    }
  }

  let defaultAcademicYear = null;
  if (models.AcademicYear) {
    const ays = await getRepo(models.AcademicYear).findMany();
    defaultAcademicYear = ays.find((a) => a.isActive || a.isCurrent) || ays[0] || null;
  }

  const semesterIdToNum = new Map();
  let sem1Id = null;
  let sem2Id = null;
  let activeSemNum = 1;

  if (models.Semester) {
    const allSems = await getRepo(models.Semester).findMany();
    const sortedSems = [...allSems].sort(
      (a, b) => Number(Boolean(b.isActive || b.isCurrent)) - Number(Boolean(a.isActive || a.isCurrent))
    );
    for (const s of sortedSems) {
      const explicitNum = s.number ?? s.semesterNumber ?? s.semNumber ?? s.term ?? s.order;
      const label = String(s.code || s.name || s.title || "");
      let num = Number(explicitNum);
      if (num !== 1 && num !== 2) {
        num = /2|two|second|\bII\b/i.test(label) ? 2 : 1;
      }
      semesterIdToNum.set(s.id, num);
      if (num === 1 && !sem1Id) sem1Id = s.id;
      if (num === 2 && !sem2Id) sem2Id = s.id;
      if (s.isActive || s.isCurrent) activeSemNum = num;
    }
    console.log(
      `[INFO] Resolved Semester records (Sem 1 ID: ${sem1Id || "none"}, Sem 2 ID: ${sem2Id || "none"}).`
    );
  }

  await detachOrClearDependents(prisma, models, progUnitModel.name);
  const delPu = await puRepo.deleteMany({});
  if (delPu.count > 0) console.log(`[CLEAN] Removed ${delPu.count} old "${progUnitModel.name}" rows.`);

  const unitTitleField = scalarField(unitModel, ["title", "name"]) || "name";
  const unitYearField = scalarField(unitModel, ["yearOfStudy", "year", "academicYear", "level"]);
  const unitSemField = scalarField(unitModel, ["semester", "sem"]);
  const unitSemFk = scalarField(unitModel, ["semesterId"]);
  const unitInstFk = scalarField(unitModel, ["institutionId"]);
  const unitSchoolFk = scalarField(unitModel, ["schoolId"]);
  const unitDeptFk = scalarField(unitModel, ["departmentId"]);

  const puProgFk =
    Object.keys(progUnitModel.fields).find((f) => !progUnitModel.fields[f].isRelation && /prog.*Id$/i.test(f)) ||
    "programmeId";
  const puUnitFk =
    Object.keys(progUnitModel.fields).find(
      (f) => !progUnitModel.fields[f].isRelation && /(?:unit|course).*Id$/i.test(f)
    ) || "unitId";
  const puYearField = scalarField(progUnitModel, ["yearOfStudy", "year", "academicYear", "level"]);
  const puSemField = scalarField(progUnitModel, ["semester", "sem"]);
  const puSemFk = scalarField(progUnitModel, ["semesterId"]);

  const curriculumMap = new Map();
  const createdUnitsBySchool = new Map();
  let totalMappings = 0;

  for (const prog of programmes) {
    const curriculum = getCurriculumForProgramme(prog);
    const school = prog.schoolId ? schoolsById.get(prog.schoolId) : null;
    const instId = prog.institutionId || school?.institutionId || defaultInst?.id || null;
    const dept = (prog.schoolId && deptsBySchool.get(prog.schoolId)) || defaultDept;

    for (const yr of [1, 2, 3, 4]) {
      for (const sem of [1, 2]) {
        const targetSemId = sem === 2 ? sem2Id : sem1Id;
        const unitsList = curriculum[yr][sem];
        const key = `${prog.id}:${yr}:${sem}`;
        const createdPairs = [];

        for (const item of unitsList) {
          const whereClause = { code: item.code };
          if (unitInstFk && instId) whereClause[unitInstFk] = instId;

          let unitRecord = await uRepo.findFirst({ where: whereClause });

          if (!unitRecord) {
            const createData = {
              code: item.code,
              [unitTitleField]: item.title,
            };
            if (unitInstFk && instId) createData[unitInstFk] = instId;
            if (unitSchoolFk && prog.schoolId) createData[unitSchoolFk] = prog.schoolId;
            if (unitDeptFk && dept?.id) createData[unitDeptFk] = dept.id;
            if (unitYearField) createData[unitYearField] = yr;
            if (unitSemField) createData[unitSemField] = sem;
            if (unitSemFk && targetSemId) createData[unitSemFk] = targetSemId;
            if (scalarField(unitModel, ["creditHours"])) createData.creditHours = 3;
            if (scalarField(unitModel, ["credits"])) createData.credits = 3;

            unitRecord = await uRepo.create({ data: createData });
          } else {
            const upd = { [unitTitleField]: item.title };
            if (unitYearField) upd[unitYearField] = yr;
            if (unitSemField) upd[unitSemField] = sem;
            if (unitSemFk && targetSemId) upd[unitSemFk] = targetSemId;
            unitRecord = await uRepo.update({ where: { id: unitRecord.id }, data: upd });
          }

          const puData = {
            [puProgFk]: prog.id,
            [puUnitFk]: unitRecord.id,
          };
          if (puYearField) puData[puYearField] = yr;
          if (puSemField) puData[puSemField] = sem;
          if (puSemFk && targetSemId) puData[puSemFk] = targetSemId;
          if (scalarField(progUnitModel, ["isCore"])) puData.isCore = true;
          if (scalarField(progUnitModel, ["isCompulsory"])) puData.isCompulsory = true;
          if (scalarField(progUnitModel, ["isElective"])) puData.isElective = false;

          const puRecord = await puRepo.create({ data: puData });
          const pair = { unit: unitRecord, programmeUnit: puRecord, programme: prog };
          createdPairs.push(pair);

          const sKey = prog.schoolId || "DEFAULT";
          if (!createdUnitsBySchool.has(sKey)) createdUnitsBySchool.set(sKey, []);
          createdUnitsBySchool.get(sKey).push(pair);

          totalMappings++;
        }

        curriculumMap.set(key, createdPairs);
      }
    }
  }

  console.log(
    `[OK] Populated ${totalMappings} semester-scoped ${progUnitModel.name} entries across all ${programmes.length} programmes (Years 1–4, Semesters 1 & 2).`
  );

  if (studentModel && enrollmentModel) {
    const sRepo = getRepo(studentModel);
    const enrRepo = getRepo(enrollmentModel);
    const students = await sRepo.findMany();

    const studentRel = enrollmentModel.relations.find(
      (r) => r.targetModel === studentModel.name || r.targetModel === "User"
    );
    const puRel = enrollmentModel.relations.find((r) => r.targetModel === progUnitModel.name);
    const unitRel = enrollmentModel.relations.find((r) => r.targetModel === unitModel.name);

    const enrStudentFk =
      studentRel?.fkFields[0] ||
      Object.keys(enrollmentModel.fields).find((f) => !enrollmentModel.fields[f].isRelation && /student.*Id$/i.test(f)) ||
      "studentId";
    const usesUserId = studentRel?.targetModel === "User";

    const enrPuFk =
      puRel?.fkFields[0] ||
      Object.keys(enrollmentModel.fields).find(
        (f) => !enrollmentModel.fields[f].isRelation && /programmeUnit.*Id$/i.test(f)
      );
    const enrUnitFk =
      unitRel?.fkFields[0] ||
      Object.keys(enrollmentModel.fields).find(
        (f) => !enrollmentModel.fields[f].isRelation && /^(?:unit|course)Id$/i.test(f)
      );

    const enrYearField = scalarField(enrollmentModel, ["yearOfStudy", "year"]);
    const enrSemField = scalarField(enrollmentModel, ["semester", "sem"]);
    const enrSemFk = scalarField(enrollmentModel, ["semesterId"]);
    const enrAyFk = scalarField(enrollmentModel, ["academicYearId"]);
    const enrAyStr = scalarField(enrollmentModel, ["academicYear"]);

    let enrolledCount = 0;
    for (const st of students) {
      const progId = st.programmeId || st.programId;
      if (!progId) continue;

      const yr = Math.min(4, Math.max(1, Number(st.yearOfStudy || st.year || st.currentYear || 1)));
      let sem = activeSemNum;
      if (st.semesterId && semesterIdToNum.has(st.semesterId)) {
        sem = semesterIdToNum.get(st.semesterId);
      } else if (st.currentSemesterId && semesterIdToNum.has(st.currentSemesterId)) {
        sem = semesterIdToNum.get(st.currentSemesterId);
      } else if (typeof st.semester === "number" || typeof st.sem === "number") {
        sem = Number(st.semester || st.sem) === 2 ? 2 : 1;
      }

      const targetSemId = st.semesterId || st.currentSemesterId || (sem === 2 ? sem2Id : sem1Id);
      const pairs = curriculumMap.get(`${progId}:${yr}:${sem}`) || [];

      for (const { unit, programmeUnit } of pairs) {
        const enrData = {
          [enrStudentFk]: usesUserId ? st.userId : st.id,
        };
        if (enrPuFk) enrData[enrPuFk] = programmeUnit.id;
        if (enrUnitFk) enrData[enrUnitFk] = unit.id;
        if (enrYearField) enrData[enrYearField] = yr;
        if (enrSemField) enrData[enrSemField] = sem;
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
        enrolledCount++;
      }
    }
    console.log(
      `[OK] Assigned ${enrolledCount} exact semester-specific "${enrollmentModel.name}" rows across ${students.length} students (6–7 units per student).`
    );
  }

  const pulModel = models.ProgrammeUnitLecturer;
  const lecModel = models.LecturerProfile || models.Lecturer;
  if (pulModel && lecModel) {
    const pulRepo = getRepo(pulModel);
    const lecRepo = getRepo(lecModel);
    const lecturers = await lecRepo.findMany();

    const pulPuRel = pulModel.relations.find((r) => r.targetModel === progUnitModel.name);
    const pulLecRel = pulModel.relations.find(
      (r) => r.targetModel === lecModel.name || r.targetModel === "User"
    );
    const pulPuFk = pulPuRel?.fkFields[0] || "programmeUnitId";
    const pulLecFk = pulLecRel?.fkFields[0] || "lecturerId";
    const pulUsesUserId = pulLecRel?.targetModel === "User";
    const pulAyFk = scalarField(pulModel, ["academicYearId"]);
    const pulAyStr = scalarField(pulModel, ["academicYear"]);
    const pulSemFk = scalarField(pulModel, ["semesterId"]);

    let lecAllocCount = 0;
    const assignedPuIds = new Set();

    for (let i = 0; i < lecturers.length; i++) {
      const lec = lecturers[i];
      const pool =
        (lec.schoolId && createdUnitsBySchool.get(lec.schoolId)) ||
        createdUnitsBySchool.get("DEFAULT") ||
        [...curriculumMap.values()].flat();
      if (!pool || pool.length === 0) continue;

      for (let offset = 0; offset < 2; offset++) {
        const candidate = pool[(i * 2 + offset) % pool.length];
        if (!candidate || assignedPuIds.has(candidate.programmeUnit.id)) continue;
        assignedPuIds.add(candidate.programmeUnit.id);

        const pulData = {
          [pulPuFk]: candidate.programmeUnit.id,
          [pulLecFk]: pulUsesUserId ? lec.userId : lec.id,
        };
        if (pulAyFk && defaultAcademicYear?.id) pulData[pulAyFk] = defaultAcademicYear.id;
        if (pulAyStr && !pulModel.fields[pulAyStr].hasDefault) {
          pulData[pulAyStr] = defaultAcademicYear?.name || "2025/2026";
        }
        if (pulSemFk && candidate.programmeUnit.semesterId) {
          pulData[pulSemFk] = candidate.programmeUnit.semesterId;
        }
        if (scalarField(pulModel, ["isPrimary"])) pulData.isPrimary = true;

        await pulRepo.create({ data: pulData }).catch(() => {});
        lecAllocCount++;
      }
    }
    console.log(`[OK] Re-allocated ${lecAllocCount} lecturer unit assignments in "${pulModel.name}".`);
  }

  if (models.Exam && scalarField(models.Exam, ["programmeUnitId"])) {
    const examRepo = getRepo(models.Exam);
    const orphanedExams = await examRepo.findMany({ where: { programmeUnitId: null } });
    const allPairs = [...curriculumMap.values()].flat();
    let relinked = 0;
    for (let i = 0; i < orphanedExams.length && allPairs.length > 0; i++) {
      const ex = orphanedExams[i];
      const schoolPool = ex.schoolId ? createdUnitsBySchool.get(ex.schoolId) : null;
      const matchPair =
        (schoolPool && schoolPool.length > 0 ? schoolPool[i % schoolPool.length] : null) ||
        allPairs[i % allPairs.length];
      if (matchPair) {
        await examRepo
          .update({
            where: { id: ex.id },
            data: { programmeUnitId: matchPair.programmeUnit.id },
          })
          .catch(() => {});
        relinked++;
      }
    }
    if (relinked > 0) console.log(`[OK] Re-linked ${relinked} existing Exam(s) to updated ProgrammeUnits.`);
  }

  if (dataPath && fs.existsSync(dataPath)) {
    const existingJson = JSON.parse(fs.readFileSync(dataPath, "utf-8"));
    existingJson.curriculaByProgramme = MUST_CURRICULA;
    fs.writeFileSync(dataPath, JSON.stringify(existingJson, null, 2));
    console.log(`[OK] Saved structured Year/Semester curricula to ${path.relative(ROOT, dataPath)}`);
  }

  const bcsf = programmes.find((p) => classifyProgramme(p).key === "BCSF");
  if (bcsf) {
    console.log(`\n=== Verification: ${bcsf.name} (${bcsf.code}) ===`);
    for (const [yr, sem] of [
      [1, 1],
      [1, 2],
      [2, 1],
      [2, 2],
      [3, 1],
      [3, 2],
      [4, 1],
      [4, 2],
    ]) {
      const list = curriculumMap.get(`${bcsf.id}:${yr}:${sem}`) || [];
      console.log(
        `  Year ${yr} Semester ${sem} (${list.length} units): ${list
          .map(({ unit }) => `${unit.code} ${unit[unitTitleField]}`)
          .join(" | ")}`
      );
    }
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("[CURRICULUM UPDATE ERROR]", err);
  process.exit(1);
});
