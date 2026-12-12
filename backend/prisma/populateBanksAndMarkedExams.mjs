#!/usr/bin/env node
import fs from "node:fs";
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

function classifyUnitDomain(unitCode = "", unitName = "") {
  const text = `${unitCode} ${unitName}`.toLowerCase();
  if (/cyber|secur|forensic|crypt|pentest|ethic.*hack|malware|incident|soc\b|network.*def/.test(text)) {
    return "CYBERSECURITY";
  }
  if (/network|routing|switching|wireless|protocol|tcp|telecom|distributed/.test(text)) {
    return "NETWORKING";
  }
  if (/database|sql|data.*warehous|dbms|information.*system|big.*data/.test(text)) {
    return "DATABASES";
  }
  if (/data.*scien|machine.*learn|artificial.*intell|neural|deep.*learn|analytics|mining/.test(text)) {
    return "DATA_SCIENCE";
  }
  if (/operating.*system|kernel|linux|architect|microprocessor|embedded|hardware|iot/.test(text)) {
    return "SYSTEMS_OS";
  }
  if (/web|mobile|software.*eng|agile|testing|devops|cloud|hci|human.*computer/.test(text)) {
    return "SOFTWARE_WEB";
  }
  if (/math|calcul|algebra|discrete|probab|statist|logic|numerical/.test(text)) {
    return "MATHEMATICS";
  }
  if (/program|algorithm|data.*struct|object.*orient|java|python|c\+\+|compil|automata/.test(text)) {
    return "PROGRAMMING";
  }
  return "COMPUTING_GENERAL";
}

const DOMAIN_TOPICS = {
  CYBERSECURITY: [
    "CIA triad and defense-in-depth architecture",
    "symmetric vs asymmetric cryptographic primitives",
    "public key infrastructure (PKI) and X.509 certificate validation",
    "TLS 1.3 handshake and perfect forward secrecy",
    "SQL injection prevention via parameterized queries",
    "Cross-Site Scripting (XSS) and Content Security Policy (CSP)",
    "Cross-Site Request Forgery (CSRF) tokens and SameSite cookies",
    "Active Directory Kerberoasting and privilege escalation mitigation",
    "role-based vs attribute-based access control (RBAC vs ABAC)",
    "network intrusion detection and Suricata/Snort rule tuning",
    "digital forensics chain of custody and volatile memory acquisition",
    "ransomware incident response containment and eradication phases",
    "zero-trust network architecture and continuous verification",
    "password hashing with Argon2id and per-user cryptographic salts",
  ],
  NETWORKING: [
    "OSI 7-layer model encapsulation and protocol data units",
    "TCP three-way handshake, flow control, and congestion avoidance",
    "IPv4 subnetting, CIDR notation, and VLSM address allocation",
    "IPv6 addressing, SLAAC, and Neighbor Discovery Protocol",
    "OSPF link-state routing areas and Dijkstra SPF calculation",
    "BGP path vector attributes and autonomous system peering",
    "VLAN trunking (IEEE 802.1Q) and inter-VLAN routing",
    "DNS recursive resolution, DNSSEC signatures, and caching TTL",
    "DHCP DORA lease lifecycle and DHCP snooping protection",
    "NAT/PAT translation tables and port forwarding mechanics",
    "IEEE 802.11ax Wi-Fi channel bonding and WPA3-SAE authentication",
    "software-defined networking (SDN) control vs data plane separation",
    "QoS traffic shaping, DSCP marking, and latency jitter budgets",
    "MPLS label switching and VPN tunneling protocols",
  ],
  DATABASES: [
    "relational algebra operations (selection, projection, join)",
    "First, Second, Third, and Boyce-Codd Normal Forms (1NF–BCNF)",
    "ACID transaction properties and write-ahead logging (WAL)",
    "B+ tree vs hash indexing and query execution plan selectivity",
    "transaction isolation levels and phantom/dirty read anomalies",
    "two-phase locking (2PL) and deadlock detection/resolution",
    "entity-relationship modeling and cardinality constraints",
    "SQL window functions, CTEs, and aggregation optimization",
    "horizontal sharding, replication lag, and CAP theorem trade-offs",
    "NoSQL document, key-value, column-family, and graph data models",
    "database role privileges, views, and row-level security",
    "point-in-time recovery (PITR) and incremental backup strategies",
    "star vs snowflake schemas in analytical data warehouses",
    "referential integrity constraints and cascading update/delete actions",
  ],
  DATA_SCIENCE: [
    "supervised vs unsupervised vs reinforcement learning paradigms",
    "bias-variance trade-off and cross-validation strategies",
    "gradient descent optimization, learning rate schedules, and momentum",
    "decision trees, random forests, and gradient boosted ensembles",
    "support vector machines and kernel trick feature spaces",
    "precision, recall, F1-score, and ROC-AUC under class imbalance",
    "principal component analysis (PCA) and dimensionality reduction",
    "k-means clustering initialization and silhouette evaluation",
    "regularization techniques (L1 Lasso, L2 Ridge, and Dropout)",
    "feature engineering, scaling, and handling missing data",
    "convolutional neural networks for spatial feature extraction",
    "transformer self-attention mechanisms and tokenization",
    "hypothesis testing, p-values, and confidence intervals",
    "data drift monitoring and reproducible ML pipelines",
  ],
  SYSTEMS_OS: [
    "process control blocks, context switching, and thread scheduling",
    "preemptive scheduling algorithms (Round Robin, SJF, MLFQ)",
    "process synchronization with mutexes, semaphores, and monitors",
    "deadlock characterization (Coffman conditions) and Banker's algorithm",
    "virtual memory paging, TLB caching, and page replacement (LRU/Clock)",
    "demand paging, copy-on-write fork(), and thrashing mitigation",
    "inode-based file systems, journaling, and disk scheduling",
    "system calls, user-mode vs kernel-mode privilege rings",
    "CPU instruction pipelining, branch prediction, and cache coherence",
    "DMA (Direct Memory Access) and interrupt-driven I/O",
    "Linux process permissions, namespaces, and cgroups isolation",
    "RAID levels (0, 1, 5, 6, 10) fault tolerance and parity",
    "embedded real-time OS (RTOS) deterministic latency deadlines",
    "memory-mapped I/O and bus arbitration protocols",
  ],
  SOFTWARE_WEB: [
    "RESTful API resource design, idempotency, and HTTP status semantics",
    "stateless JWT authentication vs server-side session management",
    "Agile Scrum ceremonies, backlog refinement, and velocity tracking",
    "SOLID object-oriented design principles and dependency injection",
    "unit, integration, and end-to-end automated testing pyramids",
    "CI/CD build pipelines, blue-green deployments, and rollback",
    "microservices vs modular monolith architectural trade-offs",
    "relational ORM query optimization and N+1 query elimination",
    "frontend state management, virtual DOM diffing, and accessibility",
    "WebSockets and Server-Sent Events for real-time telemetry",
    "containerization with Docker multi-stage builds and orchestration",
    "software requirements specification (SRS) and user acceptance criteria",
    "code review practices, static analysis, and technical debt",
    "rate limiting, circuit breakers, and fault-tolerant API gateways",
  ],
  MATHEMATICS: [
    "propositional logic, truth tables, and logical equivalence",
    "mathematical induction and recursive recurrence relations",
    "set theory, injective/surjective functions, and equivalence relations",
    "graph theory, Eulerian/Hamiltonian paths, and spanning trees",
    "modular arithmetic, Euclidean GCD, and prime factorization",
    "combinatorics, permutations, combinations, and Pigeonhole Principle",
    "matrix operations, determinants, eigenvalues, and eigenvectors",
    "limits, continuity, and partial differentiation rules",
    "probability distributions (Binomial, Poisson, Normal)",
    "Bayes' theorem and conditional probability inference",
    "Boolean algebra simplification and Karnaugh maps",
    "linear programming constraints and feasible region optimization",
    "asymptotic notation (Big-O, Big-Theta, Big-Omega) growth rates",
    "vectors, dot/cross products, and linear independence",
  ],
  PROGRAMMING: [
    "time and space complexity analysis using Big-O notation",
    "arrays, linked lists, stacks, and circular queues",
    "binary search trees, AVL self-balancing rotations, and heaps",
    "hash tables, collision resolution (chaining vs open addressing)",
    "graph traversal algorithms (BFS, DFS, topological sort)",
    "divide-and-conquer sorting (Merge Sort, Quick Sort) stability",
    "dynamic programming memoization vs bottom-up tabulation",
    "encapsulation, inheritance, polymorphism, and abstraction",
    "recursion call stack frames and tail-call optimization",
    "exception handling, resource cleanup, and defensive programming",
    "generics/templates and static vs dynamic type checking",
    "concurrent programming, race conditions, and thread safety",
    "lexical analysis, syntax parsing, and abstract syntax trees",
    "greedy algorithm optimal substructure proofs",
  ],
  COMPUTING_GENERAL: [
    "systems analysis and feasibility evaluation methodologies",
    "enterprise IT governance, risk management, and compliance",
    "information systems lifecycle and stakeholder requirements",
    "data communication fundamentals and network topologies",
    "cloud service models (IaaS, PaaS, SaaS) and shared responsibility",
    "algorithmic problem decomposition and structured pseudocode",
    "database normalization and structured query reporting",
    "digital ethics, data privacy regulations, and intellectual property",
    "hardware-software interface and peripheral bus architectures",
    "project scheduling with critical path method (CPM) and Gantt charts",
    "business continuity planning and disaster recovery objectives (RTO/RPO)",
    "user-centered interface design and usability heuristics",
    "version control branching workflows and collaborative auditing",
    "performance benchmarking, bottleneck profiling, and capacity planning",
  ],
};

function generate84QuestionsForUnit(unitCode, unitName) {
  const domain = classifyUnitDomain(unitCode, unitName);
  const topics = DOMAIN_TOPICS[domain] || DOMAIN_TOPICS.COMPUTING_GENERAL;
  const markPool = [1, 2, 2, 3, 4, 5, 6, 8, 10, 12];
  const questions = [];

  for (let i = 0; i < 84; i++) {
    const topic = topics[i % topics.length];
    const variant = Math.floor(i / topics.length) + 1;
    const marks = markPool[i % markPool.length];
    const mod = i % 4;

    if (mod === 0 || mod === 1) {
      const stems = [
        `[${unitCode}] In ${unitName}, which statement accurately describes ${topic} (Scenario ${variant})?`,
        `[${unitCode}] When applying ${topic} in ${unitName}, what is the primary technical outcome (Case ${variant})?`,
        `[${unitCode}] Which mechanism is directly responsible for ensuring reliability in ${topic} within ${unitName} (Set ${variant})?`,
        `[${unitCode}] During system evaluation in ${unitName}, how does ${topic} prevent operational failure (Assessment ${variant})?`,
        `[${unitCode}] Identify the standard engineering rule governing ${topic} in ${unitName} (Module ${variant}).`,
        `[${unitCode}] What distinguishes an optimal implementation of ${topic} in ${unitName} (Review ${variant})?`,
      ];
      const statement = stems[(i + variant) % stems.length];
      const correctIdx = i % 4;
      const optionTexts = [
        `Enforces deterministic validation, structured state control, and verifiable integrity across ${topic}.`,
        `Bypasses verification checks entirely in favor of unvalidated broadcast execution.`,
        `Eliminates all metadata tracking and disables error recovery across subsystem boundaries.`,
        `Relies exclusively on manual intervention without automated boundary constraints.`,
      ];
      const rotated = [0, 1, 2, 3].map((pos) => {
        const srcIdx = (pos - correctIdx + 4) % 4;
        return {
          text: optionTexts[srcIdx],
          isCorrect: srcIdx === 0,
        };
      });
      questions.push({
        statement,
        type: "SINGLE_CHOICE",
        marks,
        options: rotated,
      });
    } else if (mod === 2) {
      const statement = `[${unitCode}] Select ALL valid engineering practices associated with ${topic} in ${unitName} (Multi-Select ${variant}).`;
      const options = [
        {
          text: `Establish measurable invariants and boundary checks for ${topic}.`,
          isCorrect: true,
        },
        {
          text: `Maintain auditable telemetry and deterministic fallback handling under load.`,
          isCorrect: true,
        },
        {
          text: `Disable input validation and ignore resource exhaustion thresholds.`,
          isCorrect: false,
        },
        {
          text: `Verify correctness against formal specification criteria before production deployment.`,
          isCorrect: variant % 2 === 1,
        },
      ];
      questions.push({
        statement,
        type: "MULTIPLE_CHOICE",
        marks: Math.max(3, marks),
        options,
      });
    } else {
      const prompts = [
        `[${unitCode}] Explain the core architecture and operational workflow of ${topic} as applied in ${unitName}. Include two practical design trade-offs (Question ${variant}).`,
        `[${unitCode}] Analyze a realistic failure scenario involving ${topic} in ${unitName}, and propose a step-by-step remediation strategy (Question ${variant}).`,
        `[${unitCode}] Compare alternative implementation approaches for ${topic} in ${unitName}, justifying your selection criteria with concrete metrics (Question ${variant}).`,
      ];
      questions.push({
        statement: prompts[variant % prompts.length],
        type: "TEXT",
        marks: Math.max(4, marks),
        options: [],
        topic,
      });
    }
  }

  return questions;
}

async function main() {
  console.log("=== Step 1: Ensuring Lecturer Allocations for Active Student Units ===");
  const allLecturers = await prisma.lecturerProfile.findMany({
    include: { user: true },
    orderBy: { createdAt: "asc" },
  });
  const allCods = await prisma.cODProfile.findMany();
  if (!allLecturers.length || !allCods.length) {
    throw new Error("No lecturers or COD profiles found in the database.");
  }

  const codBySchool = new Map();
  for (const cod of allCods) {
    if (!codBySchool.has(cod.schoolId)) codBySchool.set(cod.schoolId, cod);
  }
  const fallbackCod = allCods[0];

  const lecturersBySchool = new Map();
  for (const lec of allLecturers) {
    if (!lecturersBySchool.has(lec.schoolId)) lecturersBySchool.set(lec.schoolId, []);
    lecturersBySchool.get(lec.schoolId).push(lec);
  }

  const confirmedGroups = await prisma.studentUnitEnrollment.groupBy({
    by: ["programmeUnitId"],
    where: { status: "CONFIRMED" },
    _count: { id: true },
  });
  const activePuIds = confirmedGroups.map((g) => g.programmeUnitId);
  const activeProgrammeUnits = await prisma.programmeUnit.findMany({
    where: { id: { in: activePuIds } },
    include: {
      unit: true,
      programme: true,
      lecturerAssignment: true,
    },
  });

  let createdAllocations = 0;
  let schoolCursor = 0;
  for (const pu of activeProgrammeUnits) {
    if (pu.lecturerAssignment) continue;
    const schoolLecs = lecturersBySchool.get(pu.programme.schoolId) || allLecturers;
    const chosenLec = schoolLecs[schoolCursor % schoolLecs.length];
    schoolCursor++;
    const chosenCod = codBySchool.get(pu.programme.schoolId) || fallbackCod;

    await prisma.programmeUnitLecturer.create({
      data: {
        programmeUnitId: pu.id,
        lecturerId: chosenLec.id,
        assignedByCodId: chosenCod.id,
      },
    });
    createdAllocations++;
  }

  const existingAllocs = await prisma.programmeUnitLecturer.findMany({
    select: { lecturerId: true, programmeUnitId: true },
  });
  const allocatedLecIds = new Set(existingAllocs.map((a) => a.lecturerId));
  const allocatedPuIds = new Set(existingAllocs.map((a) => a.programmeUnitId));

  const unassignedPus = await prisma.programmeUnit.findMany({
    where: { id: { notIn: [...allocatedPuIds] } },
    include: { programme: true },
  });

  for (const lec of allLecturers) {
    if (allocatedLecIds.has(lec.id)) continue;
    const candidatePu =
      unassignedPus.find((p) => !allocatedPuIds.has(p.id) && p.programme.schoolId === lec.schoolId) ||
      unassignedPus.find((p) => !allocatedPuIds.has(p.id));
    if (!candidatePu) break;
    const chosenCod = codBySchool.get(candidatePu.programme.schoolId) || fallbackCod;
    await prisma.programmeUnitLecturer.create({
      data: {
        programmeUnitId: candidatePu.id,
        lecturerId: lec.id,
        assignedByCodId: chosenCod.id,
      },
    });
    allocatedPuIds.add(candidatePu.id);
    allocatedLecIds.add(lec.id);
    createdAllocations++;
  }

  console.log(`[OK] Created ${createdAllocations} missing ProgrammeUnitLecturer allocations.`);

  console.log("\n=== Step 2: Populating >= 80 Relevant Questions per Lecturer Assigned Unit ===");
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

  let totalBankQuestionsAdded = 0;
  let unitsToppedUp = 0;

  for (const alloc of allocations) {
    const existingItems = await prisma.questionBankItem.findMany({
      where: {
        lecturerId: alloc.lecturerId,
        programmeUnitId: alloc.programmeUnitId,
      },
      select: { id: true, statement: true },
    });

    if (existingItems.length >= 84) continue;

    const existingStatements = new Set(existingItems.map((item) => item.statement.trim()));
    const generated = generate84QuestionsForUnit(
      alloc.programmeUnit.unit.code,
      alloc.programmeUnit.unit.name,
    );

    const needed = 84 - existingItems.length;
    let addedForUnit = 0;

    for (const q of generated) {
      if (addedForUnit >= needed) break;
      if (existingStatements.has(q.statement.trim())) continue;
      existingStatements.add(q.statement.trim());

      await prisma.questionBankItem.create({
        data: {
          lecturerId: alloc.lecturerId,
          programmeUnitId: alloc.programmeUnitId,
          statement: q.statement,
          type: q.type,
          marks: q.marks,
          options: q.options.length
            ? {
                create: q.options.map((opt, idx) => ({
                  text: opt.text,
                  isCorrect: opt.isCorrect,
                  position: idx + 1,
                })),
              }
            : undefined,
        },
      });
      addedForUnit++;
      totalBankQuestionsAdded++;
    }
    if (addedForUnit > 0) unitsToppedUp++;
  }

  console.log(
    `[OK] Populated ${totalBankQuestionsAdded} new questions across ${unitsToppedUp} lecturer unit banks (every assigned unit now has >= 84 questions).`,
  );

  console.log("\n=== Step 3: Populating Completed Exams, Marking Center Grades & Student Results ===");
  const existingCompletedExams = await prisma.exam.findMany({
    where: {
      status: "COMPLETED",
      OR: [
        { title: { contains: "Continuous Assessment Test 1 (CAT 1)" } },
        { title: { contains: "Continuous Assessment Test 2 (CAT 2)" } },
      ],
    },
    select: { id: true },
  });
  if (existingCompletedExams.length > 0) {
    const oldIds = existingCompletedExams.map((e) => e.id);
    await prisma.studentAnswer.deleteMany({ where: { attempt: { examId: { in: oldIds } } } });
    await prisma.examAttempt.deleteMany({ where: { examId: { in: oldIds } } });
    await prisma.exam.deleteMany({ where: { id: { in: oldIds } } });
    console.log(`[CLEANUP] Removed ${oldIds.length} previous CAT exam records before regenerating.`);
  }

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

    const bankItems = await prisma.questionBankItem.findMany({
      where: {
        lecturerId: lecturer.id,
        programmeUnitId: offering.id,
      },
      include: { options: { orderBy: { position: "asc" } } },
      orderBy: { createdAt: "asc" },
    });

    if (bankItems.length < 15) continue;

    const examConfigs = [
      {
        title: `${offering.unit.code}: Continuous Assessment Test 1 (CAT 1)`,
        instructions: `Answer all questions carefully. Section A comprises objective questions and Section B comprises structured written analysis for ${offering.unit.name}.`,
        daysAgo: 18,
        durationMinutes: 60,
        sliceStart: 0,
        sliceCount: 10,
      },
      ...(confirmedEnrollments.length > 0
        ? [
            {
              title: `${offering.unit.code}: Continuous Assessment Test 2 (CAT 2)`,
              instructions: `Closed-book supervised assessment covering applied problem solving and analytical scenarios in ${offering.unit.name}.`,
              daysAgo: 6,
              durationMinutes: 90,
              sliceStart: 12,
              sliceCount: 12,
            },
          ]
        : []),
    ];

    for (const cfg of examConfigs) {
      const selectedBank = bankItems.slice(cfg.sliceStart, cfg.sliceStart + cfg.sliceCount);
      const startsAt = new Date(now.getTime() - cfg.daysAgo * 24 * 3600_000);
      const endsAt = new Date(startsAt.getTime() + cfg.durationMinutes * 60_000);
      const releasedAt = new Date(startsAt.getTime() - 2 * 3600_000);
      const markedTimestamp = new Date(endsAt.getTime() + 18 * 3600_000);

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
        const ability = 0.56 + deterministicFloat(`${student.id}:${exam.id}:ability`) * 0.38;
        const offsetMin = Math.floor(deterministicFloat(`${student.id}:${exam.id}:offset`) * 8);
        const durationUsed = Math.max(
          25,
          Math.floor(cfg.durationMinutes * (0.65 + deterministicFloat(`${student.id}:${exam.id}:dur`) * 0.3)),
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
            const chosen = gotRight || !wrongOpts.length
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
            if (qRoll <= ability * 0.85) {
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
            const ratio = Math.min(1, Math.max(0.5, ability + (qRoll - 0.5) * 0.25));
            const awarded = Number((Math.round(maxQMarks * ratio * 2) / 2).toFixed(2));
            totalAwarded += awarded;

            const sampleResponses = [
              `In ${offering.unit.name}, this mechanism enforces state validation, structured verification, and fault isolation across components. Key trade-offs include computational overhead versus strict consistency guarantees under peak concurrency.`,
              `To remediate this failure mode, we first isolate the affected subsystem, audit boundary preconditions, apply deterministic validation controls, and verify recovery telemetry against baseline SLA thresholds.`,
              `Comparing both architectures, a modular layered approach improves maintainability and auditability while keeping latency predictable, whereas monolithic coupling increases regression risk during scaling.`,
            ];
            const feedbackNotes =
              awarded >= maxQMarks * 0.85
                ? "Comprehensive, well-structured analysis demonstrating strong command of core principles."
                : awarded >= maxQMarks * 0.65
                  ? "Solid explanation of key concepts; include deeper quantitative trade-offs for full credit."
                  : "Good foundational points covered; expand on mitigation steps and edge-case behavior.";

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

  console.log(`[OK] Created ${totalExamsCreated} completed exams across lecturer marking centers.`);
  console.log(`[OK] Populated & marked ${totalAttemptsGraded} student exam attempts with itemized answers and scores.`);

  const [minBankCount, sampleResults, sampleMarking] = await Promise.all([
    prisma.questionBankItem.groupBy({
      by: ["lecturerId", "programmeUnitId"],
      _count: { id: true },
      orderBy: { _count: { id: "asc" } },
      take: 1,
    }),
    prisma.examAttempt.findMany({
      where: { markedAt: { not: null } },
      include: {
        student: { include: { user: true } },
        exam: { include: { unit: true, questions: { select: { marks: true } } } },
      },
      take: 6,
    }),
    prisma.exam.findMany({
      where: { status: "COMPLETED" },
      include: {
        unit: true,
        assignments: { include: { lecturer: { include: { user: true } } } },
        _count: { select: { attempts: true } },
      },
      take: 6,
    }),
  ]);

  console.log("\n=== Verification Summary ===");
  console.log(
    `Minimum questions in any lecturer assigned unit bank: ${minBankCount[0]?._count?.id ?? 0} (target >= 80)`,
  );
  console.log("\nSample Marked Exams in Lecturer Marking Centers:");
  for (const ex of sampleMarking) {
    const lecName = ex.assignments[0]?.lecturer?.user?.fullName || "Assigned Lecturer";
    console.log(`  - [${ex.unit.code}] ${ex.title} | Lecturer: ${lecName} | Marked Submissions: ${ex._count.attempts}`);
  }
  console.log("\nSample Student Published Results:");
  for (const att of sampleResults) {
    const maxMarks = att.exam.questions.reduce((s, q) => s + Number(q.marks), 0);
    console.log(
      `  - ${att.student.user.fullName} (${att.student.registrationNumber}) | ${att.exam.title} -> ${att.totalMarks}/${maxMarks}`,
    );
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("[POPULATE EXAMS & BANKS ERROR]", err);
  process.exit(1);
});
