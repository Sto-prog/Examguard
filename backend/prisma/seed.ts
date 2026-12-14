import {
  AccountStatus,
  AttemptStatus,
  EnrollmentStatus,
  EventSeverity,
  ExamStatus,
  PrismaClient,
  QuestionType,
  ReviewStatus,
  Role,
  StudentLeadershipRole,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';

const prisma = new PrismaClient();

/**
 * Deterministic UUID v4-formatted ID generator so re-running the seed script
 * updates existing records cleanly without duplicating rows.
 */
function deterministicUuid(namespace: string): string {
  const hex = createHash('sha256').update(`examguard-must:${namespace}`).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

async function safeUpsert<T>(
  delegate: {
    findUnique: (args: any) => Promise<any>;
    findMany?: (args: any) => Promise<any[]>;
    update: (args: any) => Promise<T>;
    create: (args: any) => Promise<T>;
  },
  args: {
    where: Record<string, any>;
    update: Record<string, any>;
    create: Record<string, any>;
    altWhere?: Record<string, any>;
  },
): Promise<T> {
  if (args.create?.id) {
    const byId = await delegate.findUnique({ where: { id: args.create.id } });
    if (byId) {
      return delegate.update({ where: { id: byId.id }, data: args.update });
    }
  }
  const byWhere = await delegate.findUnique({ where: args.where });
  if (byWhere) {
    return delegate.update({ where: { id: byWhere.id }, data: args.update });
  }
  if (args.altWhere && delegate.findMany) {
    const matches = await delegate.findMany({
      where: args.altWhere,
      orderBy: { createdAt: 'asc' },
      take: 1,
    });
    if (matches.length > 0) {
      return delegate.update({ where: { id: matches[0].id }, data: args.update });
    }
  }
  return delegate.create({ data: args.create });
}


/**
 * Mirrors ExamCryptoService master key derivation and AES-256-GCM at-rest
 * encryption so seeded exams decrypt seamlessly in Lecturer Marking Centre
 * and Student Attempt views.
 */
function deriveMasterKey(envName: string, purpose: string): Buffer {
  const hex = process.env[envName]?.trim();
  if (hex && /^[0-9a-fA-F]{64}$/.test(hex)) {
    return Buffer.from(hex, 'hex');
  }
  const fallbackSeed =
    process.env.JWT_SECRET || process.env.DATABASE_URL || 'examguard-local-dev-seed';
  return createHash('sha256')
    .update(`examguard-dev:${purpose}:${fallbackSeed}`, 'utf8')
    .digest();
}

const QUESTION_MASTER_KEY = deriveMasterKey('EXAM_MASTER_KEY_HEX', 'exam-questions');
const ANSWER_MASTER_KEY = deriveMasterKey('ANSWER_MASTER_KEY_HEX', 'answer-secrets');

function encryptAtRest(key: Buffer, payload: unknown, aad: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([ciphertext, authTag]);
  return {
    ciphertextWithTagBase64: combined.toString('base64'),
    ivBase64: iv.toString('base64'),
  };
}

interface QuestionTemplate {
  statement: string;
  type: QuestionType;
  marks: number;
  options: Array<{ text: string; isCorrect: boolean }>;
  sampleWrittenAnswer?: string;
}

const UNIT_QUESTION_BANKS: Record<string, QuestionTemplate[]> = {
  // =========================================================================
  // SCHOOL OF COMPUTING AND INFORMATICS (SCI)
  // =========================================================================
  'CCS 3101': [
    {
      statement: 'Which CPU register holds the memory address of the next instruction to be fetched and executed?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Program Counter (PC)', isCorrect: true },
        { text: 'Memory Data Register (MDR)', isCorrect: false },
        { text: 'Accumulator (ACC)', isCorrect: false },
        { text: 'Stack Pointer (SP)', isCorrect: false },
      ],
    },
    {
      statement: 'Convert the unsigned 8-bit binary value 10110101 to hexadecimal.',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: '0xB5', isCorrect: true },
        { text: '0xA5', isCorrect: false },
        { text: '0xB3', isCorrect: false },
        { text: '0xD5', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the role of the Arithmetic Logic Unit (ALU), Control Unit (CU), and system buses during the fetch-decode-execute cycle.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'The Control Unit fetches the opcode via the address/data buses and decodes control signals; the ALU performs arithmetic and bitwise operations on register operands; the system bus coordinates address, data, and control transfers between CPU and memory.',
    },
  ],
  'CCS 3102': [
    {
      statement: 'Which standard C library function dynamically allocates uninitialized memory on the heap and returns a void pointer?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'malloc()', isCorrect: true },
        { text: 'sizeof()', isCorrect: false },
        { text: 'strcpy()', isCorrect: false },
        { text: 'scanf()', isCorrect: false },
      ],
    },
    {
      statement: 'What prevents a dangling pointer after releasing heap memory in C?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Calling free(ptr) and immediately setting ptr = NULL', isCorrect: true },
        { text: 'Declaring ptr as static inside main()', isCorrect: false },
        { text: 'Casting ptr to an integer type', isCorrect: false },
        { text: 'Incrementing ptr before calling free()', isCorrect: false },
      ],
    },
    {
      statement: 'Differentiate between passing arguments by value and passing pointers in C, illustrating with swapping two integers.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Pass-by-value copies the argument into the callee stack frame so mutations do not affect caller variables. Passing pointers (&a, &b) lets the function dereference (*x, *y) and mutate the caller variables directly.',
    },
  ],
  'CCS 3103': [
    {
      statement: 'Which object-oriented mechanism allows a subclass to provide a specific implementation of a method declared in its superclass?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Runtime Method Overriding', isCorrect: true },
        { text: 'Static Import', isCorrect: false },
        { text: 'Constructor Chaining', isCorrect: false },
        { text: 'Package Sealing', isCorrect: false },
      ],
    },
    {
      statement: 'Which access modifier restricts member visibility strictly to the declaring class?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'private', isCorrect: true },
        { text: 'protected', isCorrect: false },
        { text: 'public', isCorrect: false },
        { text: 'default (package-private)', isCorrect: false },
      ],
    },
    {
      statement: 'Explain how encapsulation and interfaces decouple implementation details from client code in object-oriented design.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Encapsulation hides internal state behind validated methods, preserving invariants. Interfaces define behavioral contracts without tying callers to concrete classes, enabling substitution and modular testing.',
    },
  ],
  'CCS 3104': [
    {
      statement: 'What is the logical negation of the universally quantified statement ∀x ∈ D, P(x)?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: '∃x ∈ D, ¬P(x)', isCorrect: true },
        { text: '∀x ∈ D, ¬P(x)', isCorrect: false },
        { text: '¬∃x ∈ D, P(x)', isCorrect: false },
        { text: '∃x ∈ D, P(x)', isCorrect: false },
      ],
    },
    {
      statement: 'How many edges does a simple undirected tree with n vertices contain?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'n - 1', isCorrect: true },
        { text: 'n', isCorrect: false },
        { text: '2n - 1', isCorrect: false },
        { text: 'n(n - 1) / 2', isCorrect: false },
      ],
    },
    {
      statement: 'Outline the two steps required to prove a statement P(n) for all integers n ≥ 1 using Mathematical Induction.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        '1) Base Case: Verify P(1) holds true. 2) Inductive Step: Assume P(k) holds for an arbitrary integer k ≥ 1 (inductive hypothesis) and prove P(k + 1) follows.',
    },
  ],
  'CCS 3205': [
    {
      statement: 'Which software testing level verifies interactions between integrated modules and external service contracts?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Integration Testing', isCorrect: true },
        { text: 'Unit Testing', isCorrect: false },
        { text: 'Static Linting', isCorrect: false },
        { text: 'Code Formatting', isCorrect: false },
      ],
    },
    {
      statement: 'In Agile Scrum, what is the primary goal of a Sprint Retrospective?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Inspect team processes and commit to actionable workflow improvements for the next sprint', isCorrect: true },
        { text: 'Assign individual performance bonuses', isCorrect: false },
        { text: 'Freeze product requirements for six months', isCorrect: false },
        { text: 'Replace automated regression tests with manual QA', isCorrect: false },
      ],
    },
    {
      statement: 'Compare functional requirements with non-functional quality attributes (such as availability, latency, and security) using concrete examples.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Functional requirements specify system behaviors (e.g., authenticating a student and recording an exam response). Non-functional requirements specify operational constraints (e.g., p95 API latency under 200 ms and AES-256-GCM encryption at rest).',
    },
  ],
  'CCS 3206': [
    {
      statement: 'What hazard occurs in a pipelined processor when an instruction depends on the result of a previous instruction still in the pipeline?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Data Hazard (RAW)', isCorrect: true },
        { text: 'Page Fault', isCorrect: false },
        { text: 'Bus Arbitration Timeout', isCorrect: false },
        { text: 'Thermal Throttling', isCorrect: false },
      ],
    },
    {
      statement: 'Which hardware technique forwards an ALU output directly to a subsequent instruction input to avoid pipeline stalls?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Operand Forwarding (Bypassing)', isCorrect: true },
        { text: 'Virtual Paging', isCorrect: false },
        { text: 'Direct Memory Access', isCorrect: false },
        { text: 'Loop Unrolling', isCorrect: false },
      ],
    },
    {
      statement: 'Explain how spatial and temporal locality govern L1/L2 CPU cache hit rates.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Temporal locality keeps recently accessed instructions/variables in fast SRAM cache lines; spatial locality prefetches contiguous cache blocks (e.g., 64 bytes) so sequential array traversals hit cache.',
    },
  ],
  'CCS 3401': [
    {
      statement: 'According to the CAP theorem, during a network partition (P), a distributed datastore must choose between which two guarantees?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Linearizable Consistency (C) and Availability (A)', isCorrect: true },
        { text: 'Encryption and Compression', isCorrect: false },
        { text: 'Horizontal Scaling and Vertical Scaling', isCorrect: false },
        { text: 'Caching and Indexing', isCorrect: false },
      ],
    },
    {
      statement: 'In the Raft consensus algorithm, how does a follower node detect that the current cluster leader has failed?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Its randomized election timeout expires without receiving AppendEntries heartbeats', isCorrect: true },
        { text: 'It polls DNS every 60 seconds', isCorrect: false },
        { text: 'It checks CPU temperature', isCorrect: false },
        { text: 'It waits for manual operator intervention', isCorrect: false },
      ],
    },
    {
      statement: 'Explain why idempotency keys are essential when retrying failed RPCs or HTTP payment/submission requests in distributed systems.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Network timeouts leave clients uncertain whether the server committed the request. Supplying a unique idempotency key lets the server deduplicate retries and return the original committed outcome without duplicate side effects.',
    },
  ],
  'CCS 3402': [
    {
      statement: 'Which search algorithm guarantees finding the optimal lowest-cost path when its heuristic function h(n) is admissible and consistent?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'A* Search', isCorrect: true },
        { text: 'Depth-First Search (DFS)', isCorrect: false },
        { text: 'Greedy Best-First Search', isCorrect: false },
        { text: 'Random Walk', isCorrect: false },
      ],
    },
    {
      statement: 'What does it mean for a heuristic h(n) to be admissible?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'h(n) never overestimates the true minimum cost to reach a goal state', isCorrect: true },
        { text: 'h(n) is always strictly greater than the path cost g(n)', isCorrect: false },
        { text: 'h(n) equals zero for every non-goal node', isCorrect: false },
        { text: 'h(n) ignores edge weights', isCorrect: false },
      ],
    },
    {
      statement: 'Contrast symbolic rule-based expert systems with statistical neural models in terms of interpretability and data requirements.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Symbolic systems encode explicit domain rules that offer transparent audit trails with minimal training data but brittle coverage. Neural models learn representations from large datasets, achieving strong perceptual accuracy at the expense of black-box opacity.',
    },
  ],
  'CCS 3403': [
    {
      statement: 'Which IT governance framework aligns enterprise IT processes and controls with business objectives and risk management?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'COBIT', isCorrect: true },
        { text: 'HDMI', isCorrect: false },
        { text: 'SMTP', isCorrect: false },
        { text: 'JPEG', isCorrect: false },
      ],
    },
    {
      statement: 'In business continuity planning, what does Recovery Point Objective (RPO) measure?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'The maximum tolerable period of data loss measured backward from an outage', isCorrect: true },
        { text: 'The total cost of purchasing backup servers', isCorrect: false },
        { text: 'The maximum number of concurrent users', isCorrect: false },
        { text: 'The CPU clock speed of failover nodes', isCorrect: false },
      ],
    },
    {
      statement: 'Distinguish between preventive, detective, and corrective controls in an information systems audit.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Preventive controls stop unauthorized actions before they occur (e.g., RBAC and MFA); detective controls identify incidents after occurrence (e.g., immutable audit logs and SIEM alerts); corrective controls restore normal operations (e.g., point-in-time database recovery).',
    },
  ],
  'CCS 3404': [
    {
      statement: 'Which Nielsen usability heuristic advises keeping users informed about system state through timely feedback?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Visibility of System Status', isCorrect: true },
        { text: 'Aesthetic and Minimalist Design', isCorrect: false },
        { text: 'Match Between System and Real World', isCorrect: false },
        { text: 'Help and Documentation', isCorrect: false },
      ],
    },
    {
      statement: 'According to Fitts’s Law, how does target size and distance affect pointer acquisition time?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Larger and closer targets are acquired significantly faster', isCorrect: true },
        { text: 'Smaller targets are always faster to click', isCorrect: false },
        { text: 'Distance has zero impact on movement time', isCorrect: false },
        { text: 'Acquisition time depends only on screen brightness', isCorrect: false },
      ],
    },
    {
      statement: 'Explain how WCAG keyboard navigation and ARIA labels improve accessibility for assistive technology users.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Logical tab order, visible focus indicators, and Escape/Enter keyboard handlers allow non-pointer navigation, while descriptive ARIA labels expose semantic roles and state changes to screen readers.',
    },
  ],
  'CCS 3201': [
    {
      statement: 'What is the worst-case time complexity of searching for an element in a balanced Binary Search Tree (AVL Tree) with n nodes?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'O(log n)', isCorrect: true },
        { text: 'O(n)', isCorrect: false },
        { text: 'O(1)', isCorrect: false },
        { text: 'O(n log n)', isCorrect: false },
      ],
    },
    {
      statement: 'Which of the following sorting algorithms have an average-case time complexity of O(n log n)? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Merge Sort', isCorrect: true },
        { text: 'Heap Sort', isCorrect: true },
        { text: 'Bubble Sort', isCorrect: false },
        { text: 'Quick Sort', isCorrect: true },
      ],
    },
    {
      statement: 'Which data structure follows the Last-In, First-Out (LIFO) principle and is used to manage function call frames?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Call Stack', isCorrect: true },
        { text: 'Priority Queue', isCorrect: false },
        { text: 'Circular Buffer', isCorrect: false },
        { text: 'Hash Table', isCorrect: false },
      ],
    },
    {
      statement: 'In graph traversal, Breadth-First Search (BFS) uses which auxiliary data structure to visit vertices level by level?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Queue (FIFO)', isCorrect: true },
        { text: 'Stack (LIFO)', isCorrect: false },
        { text: 'Disjoint Set Union', isCorrect: false },
        { text: 'Min-Heap', isCorrect: false },
      ],
    },
    {
      statement: 'Explain how collision resolution using Separate Chaining differs from Open Addressing (Linear Probing) in hash tables, including cache locality trade-offs.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Separate chaining stores colliding keys in a linked list or bucket at each slot, avoiding primary clustering at the cost of pointer overhead. Linear probing stores all entries directly inside the contiguous array, offering superior CPU cache locality but suffering from primary clustering as load factor exceeds 0.7.',
    },
    {
      statement: 'Compare Dijkstra’s shortest-path algorithm with Bellman-Ford regarding edge-weight constraints and asymptotic runtime.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Dijkstra requires non-negative edge weights and runs in O((V + E) log V) using a binary min-heap. Bellman-Ford supports negative edge weights and detects negative-weight cycles in O(V * E) time.',
    },
  ],
  'CCS 3202': [
    {
      statement: 'In Java, which keyword prevents a class from being subclassed and prevents a method from being overridden?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'final', isCorrect: true },
        { text: 'static', isCorrect: false },
        { text: 'abstract', isCorrect: false },
        { text: 'volatile', isCorrect: false },
      ],
    },
    {
      statement: 'Which of the following are core pillars of Object-Oriented Programming? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Encapsulation', isCorrect: true },
        { text: 'Polymorphism', isCorrect: true },
        { text: 'Inheritance', isCorrect: true },
        { text: 'Compilation', isCorrect: false },
      ],
    },
    {
      statement: 'What distinguishes an abstract class from an interface in modern Java?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'An abstract class can maintain instance state (non-static fields) and constructors, whereas interfaces cannot have instance fields', isCorrect: true },
        { text: 'Interfaces cannot contain any method implementations', isCorrect: false },
        { text: 'A class can extend multiple abstract classes simultaneously', isCorrect: false },
        { text: 'Abstract classes cannot declare abstract methods', isCorrect: false },
      ],
    },
    {
      statement: 'Which exception category in Java is verified at compile time and must either be caught or declared in the method signature?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Checked Exceptions (e.g., IOException)', isCorrect: true },
        { text: 'RuntimeException subclasses (e.g., NullPointerException)', isCorrect: false },
        { text: 'JVM Errors (e.g., OutOfMemoryError)', isCorrect: false },
        { text: 'AssertionError', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the Liskov Substitution Principle (LSP) in SOLID design and illustrate how violating it breaks polymorphic code.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'LSP states that objects of a superclass must be replaceable with objects of its subclasses without altering program correctness. Having a Square subclass override setWidth and setHeight independently on a Rectangle base class breaks invariants expected by callers.',
    },
    {
      statement: 'Describe how Java Generics enforce compile-time type safety and what type erasure means at runtime.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Generics parameterize classes and methods over types so invalid casts are caught at compile time. During compilation, type erasure replaces unbounded type parameters with Object and inserts synthetic casts in bytecode.',
    },
  ],
  'CCS 3301': [
    {
      statement: 'A relational schema is in Third Normal Form (3NF) if it is in 2NF and satisfies which additional condition?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'No non-prime attribute is transitively dependent on any candidate key', isCorrect: true },
        { text: 'Every determinant is a superkey without exception', isCorrect: false },
        { text: 'All multi-valued dependencies are eliminated', isCorrect: false },
        { text: 'Every table contains at most one foreign key', isCorrect: false },
      ],
    },
    {
      statement: 'Which properties constitute the ACID guarantees of relational database transactions? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Atomicity', isCorrect: true },
        { text: 'Consistency', isCorrect: true },
        { text: 'Isolation', isCorrect: true },
        { text: 'Durability', isCorrect: true },
      ],
    },
    {
      statement: 'Why are B+ Trees preferred over standard binary trees for disk-based database indexes?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'High branching factor minimizes disk block I/O depth and linked leaf nodes accelerate range scans', isCorrect: true },
        { text: 'B+ Trees require zero disk storage for internal keys', isCorrect: false },
        { text: 'B+ Trees do not require balancing after insertions', isCorrect: false },
        { text: 'B+ Trees only support equality lookups', isCorrect: false },
      ],
    },
    {
      statement: 'Which SQL isolation level prevents dirty reads and non-repeatable reads, while still potentially allowing phantom reads in some engines?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'REPEATABLE READ', isCorrect: true },
        { text: 'READ UNCOMMITTED', isCorrect: false },
        { text: 'READ COMMITTED', isCorrect: false },
        { text: 'NO ISOLATION', isCorrect: false },
      ],
    },
    {
      statement: 'Explain how Write-Ahead Logging (WAL) enables crash recovery in PostgreSQL without flushing dirty data pages on every commit.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'WAL guarantees that log records describing changes are flushed to durable storage before the corresponding dirty buffer pages are written to disk. On crash recovery, REDO replays committed WAL records from the last checkpoint and UNDO rolls back uncommitted changes.',
    },
    {
      statement: 'Discuss when denormalization is justified in an analytical or high-throughput reporting database and how data integrity is maintained.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Denormalization reduces expensive multi-table joins in read-heavy workloads such as star-schema data warehouses. Integrity is preserved via materialized views, database triggers, or idempotent ETL pipelines.',
    },
  ],
  'CCS 3304': [
    {
      statement: 'Which four conditions must hold simultaneously for a resource deadlock to occur (Coffman conditions)? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Mutual Exclusion', isCorrect: true },
        { text: 'Hold and Wait', isCorrect: true },
        { text: 'No Preemption', isCorrect: true },
        { text: 'Circular Wait', isCorrect: true },
      ],
    },
    {
      statement: 'In virtual memory management, what hardware component caches recent virtual-to-physical page translations?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Translation Lookaside Buffer (TLB)', isCorrect: true },
        { text: 'Arithmetic Logic Unit (ALU)', isCorrect: false },
        { text: 'Direct Memory Access (DMA) Controller', isCorrect: false },
        { text: 'Instruction Decoder', isCorrect: false },
      ],
    },
    {
      statement: 'Which CPU scheduling algorithm minimizes average waiting time for a known batch of processes but can cause starvation of long jobs?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Shortest Job First (SJF)', isCorrect: true },
        { text: 'Round Robin (RR)', isCorrect: false },
        { text: 'First-Come, First-Served (FCFS)', isCorrect: false },
        { text: 'Lottery Scheduling', isCorrect: false },
      ],
    },
    {
      statement: 'What occurs during a context switch between two processes belonging to different address spaces?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'The kernel saves CPU registers/PCB state, switches page table base registers (CR3), and loads the next process state', isCorrect: true },
        { text: 'The CPU formats secondary storage swap partitions', isCorrect: false },
        { text: 'All user-space heap memory is copied to disk', isCorrect: false },
        { text: 'The BIOS reinitializes peripheral interrupts', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the phenomenon of virtual memory thrashing and describe how working-set tracking mitigates it.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Thrashing occurs when processes lack enough physical frames to hold their active pages, causing continuous page faults and disk I/O while CPU utilization collapses. Tracking each process working set ensures the OS suspends processes when total working-set demand exceeds available frames.',
    },
    {
      statement: 'Compare user-level threads (many-to-one) with kernel-level threads (one-to-one) on multicore systems.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'User-level threads switch fast in user space without syscalls, but a blocking syscall blocks the entire process and cannot run in parallel across cores. Kernel-level threads are scheduled independently across cores by the OS at slightly higher syscall overhead.',
    },
  ],
  'CCS 3307': [
    {
      statement: 'At which layer of the OSI reference model does IPv4/IPv6 logical addressing and packet routing operate?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Layer 3 — Network Layer', isCorrect: true },
        { text: 'Layer 2 — Data Link Layer', isCorrect: false },
        { text: 'Layer 4 — Transport Layer', isCorrect: false },
        { text: 'Layer 1 — Physical Layer', isCorrect: false },
      ],
    },
    {
      statement: 'Which mechanisms does TCP use to provide reliable, ordered byte-stream delivery? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Sequence and Acknowledgment numbers', isCorrect: true },
        { text: 'Sliding window flow control', isCorrect: true },
        { text: 'Retransmission timers', isCorrect: true },
        { text: 'ARP broadcast caching', isCorrect: false },
      ],
    },
    {
      statement: 'How many usable host IPv4 addresses exist in a /26 subnet mask (255.255.255.192)?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: '62 usable hosts', isCorrect: true },
        { text: '64 usable hosts', isCorrect: false },
        { text: '30 usable hosts', isCorrect: false },
        { text: '126 usable hosts', isCorrect: false },
      ],
    },
    {
      statement: 'Which protocol resolves a known IPv4 address on a local Ethernet LAN to its corresponding MAC hardware address?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Address Resolution Protocol (ARP)', isCorrect: true },
        { text: 'Dynamic Host Configuration Protocol (DHCP)', isCorrect: false },
        { text: 'Border Gateway Protocol (BGP)', isCorrect: false },
        { text: 'Internet Control Message Protocol (ICMP)', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the TCP three-way handshake and describe how SYN flood attacks exploit half-open connection state.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'The client sends SYN, the server replies with SYN-ACK and allocates a TCB entry, and the client completes with ACK. In a SYN flood, spoofed SYN packets exhaust the server backlog queue with half-open connections unless mitigated via SYN cookies.',
    },
    {
      statement: 'Contrast distance-vector routing (e.g., RIP) with link-state routing (e.g., OSPF) in terms of topology visibility and convergence speed.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Distance-vector routers exchange periodic hop-count vectors only with immediate neighbors, converging slowly and risking count-to-infinity loops. Link-state routers flood LSAs across the area so every router builds an identical topology graph and computes shortest paths via Dijkstra.',
    },
  ],
  'CSF 3302': [
    {
      statement: 'Why is AES-256-GCM classified as an Authenticated Encryption with Associated Data (AEAD) cipher mode?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'It simultaneously provides confidentiality via CTR encryption and integrity/authenticity via a GMAC authentication tag', isCorrect: true },
        { text: 'It uses asymmetric RSA keys for every 128-bit block', isCorrect: false },
        { text: 'It eliminates the need for a unique Initialization Vector (IV)', isCorrect: false },
        { text: 'It compresses plaintext before applying ECB mode', isCorrect: false },
      ],
    },
    {
      statement: 'Which security properties are provided by a valid digital signature created with a sender’s private key? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Message Integrity', isCorrect: true },
        { text: 'Sender Authentication', isCorrect: true },
        { text: 'Non-repudiation', isCorrect: true },
        { text: 'Payload Confidentiality', isCorrect: false },
      ],
    },
    {
      statement: 'What catastrophic failure occurs if the same nonce/IV is reused twice with the same key in AES-GCM?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Keystream XOR cancellation leaks plaintext differences and allows attackers to recover the GHASH authentication key', isCorrect: true },
        { text: 'The cipher automatically falls back to SHA-1 hashing', isCorrect: false },
        { text: 'Only the first byte of ciphertext becomes decryptable', isCorrect: false },
        { text: 'No security impact occurs if AAD is empty', isCorrect: false },
      ],
    },
    {
      statement: 'In TLS 1.3, how is Perfect Forward Secrecy (PFS) achieved during session key establishment?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'By performing an Ephemeral Diffie-Hellman (ECDHE) key exchange whose session keys are discarded after the session', isCorrect: true },
        { text: 'By encrypting the premaster secret directly with the server’s static RSA certificate key', isCorrect: false },
        { text: 'By reusing a static pre-shared AES key across all clients', isCorrect: false },
        { text: 'By disabling certificate revocation checks', isCorrect: false },
      ],
    },
    {
      statement: 'Explain how HKDF (HMAC-based Key Derivation Function) separates Extract and Expand phases when deriving session keys from shared secrets.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'HKDF-Extract concentrates entropy from input keying material and salt into a fixed-length pseudorandom key (PRK). HKDF-Expand then derives multiple cryptographically independent output keys bound to distinct context info strings.',
    },
    {
      statement: 'Analyze the risks of PKI certificate authority compromise and explain how Certificate Transparency (CT) logs mitigate rogue certificates.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'A compromised CA can issue fraudulent certificates for any domain, enabling MitM interception. CT requires CAs to append issued certificates to public, append-only Merkle-tree logs monitored by domain owners.',
    },
  ],
  'CSF 3305': [
    {
      statement: 'According to RFC 3227 Order of Volatility, which evidence source should be collected FIRST during live incident response?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'CPU registers, cache, and volatile RAM memory contents', isCorrect: true },
        { text: 'Powered-off archival backup tapes', isCorrect: false },
        { text: 'Hard disk partition tables', isCorrect: false },
        { text: 'Printed firewall configuration binders', isCorrect: false },
      ],
    },
    {
      statement: 'Which practices preserve forensic soundness and chain of custody when acquiring a suspect disk image? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Using a hardware write-blocker on the source drive', isCorrect: true },
        { text: 'Computing SHA-256 cryptographic hashes before and after imaging', isCorrect: true },
        { text: 'Documenting every transfer of physical/digital evidence with timestamps and signatures', isCorrect: true },
        { text: 'Booting directly into the suspect OS to inspect recent files', isCorrect: false },
      ],
    },
    {
      statement: 'In NTFS file systems, where are file timestamps ($STANDARD_INFORMATION and $FILE_NAME) and small resident files stored?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Master File Table ($MFT)', isCorrect: true },
        { text: 'BIOS CMOS NVRAM', isCorrect: false },
        { text: 'Pagefile.sys', isCorrect: false },
        { text: 'MBR Bootstrap Code', isCorrect: false },
      ],
    },
    {
      statement: 'Which Volatility 3 plugin inspects active and terminated network sockets and TCP connections in a Windows memory dump?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'windows.netscan', isCorrect: true },
        { text: 'windows.hashdump', isCorrect: false },
        { text: 'windows.mftscan', isCorrect: false },
        { text: 'windows.driverscan', isCorrect: false },
      ],
    },
    {
      statement: 'Explain how timestomping attacks modify NTFS metadata and how a forensic analyst detects timestamp manipulation using $MFT attributes.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Timestomping alters user-modifiable timestamps in $STANDARD_INFORMATION via Win32 APIs. Analysts compare $STANDARD_INFORMATION against kernel-protected $FILE_NAME timestamps and $UsnJrnl sequence records to expose discrepancies.',
    },
    {
      statement: 'Outline the containment, eradication, and recovery phases of NIST SP 800-61 following a ransomware intrusion on a university server.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Containment isolates affected VLAN segments and preserves memory images. Eradication removes persistence mechanisms, compromised credentials, and malware artifacts. Recovery rebuilds systems from verified clean images and restores immutable backups.',
    },
  ],
  'CDS 3301': [
    {
      statement: 'What problem does L1 (Lasso) regularization uniquely solve compared to L2 (Ridge) regularization in linear models?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'It drives irrelevant feature weights to exact zero, performing embedded feature selection', isCorrect: true },
        { text: 'It guarantees a closed-form analytical matrix inverse without gradient descent', isCorrect: false },
        { text: 'It eliminates bias on non-linear decision boundaries', isCorrect: false },
        { text: 'It converts classification targets into continuous probabilities', isCorrect: false },
      ],
    },
    {
      statement: 'Which evaluation metrics are appropriate for an imbalanced binary classification dataset (e.g., 2% fraud rate)? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Precision-Recall AUC (PR-AUC)', isCorrect: true },
        { text: 'F1-Score', isCorrect: true },
        { text: 'Matthews Correlation Coefficient (MCC)', isCorrect: true },
        { text: 'Raw Overall Accuracy alone', isCorrect: false },
      ],
    },
    {
      statement: 'In gradient boosted decision trees (e.g., XGBoost), what does each newly added weak learner fit?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'The negative gradient (pseudo-residuals) of the loss function from the current ensemble', isCorrect: true },
        { text: 'An independent bootstrap sample trained in parallel with equal voting weights', isCorrect: false },
        { text: 'The principal eigenvectors of the covariance matrix', isCorrect: false },
        { text: 'Randomly permuted target labels', isCorrect: false },
      ],
    },
    {
      statement: 'Why must feature scaling (e.g., StandardScaler) be fit exclusively on the training fold inside cross-validation?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Fitting on the entire dataset leaks validation distribution statistics into training, causing optimistic bias', isCorrect: true },
        { text: 'Validation samples cannot contain floating-point numbers', isCorrect: false },
        { text: 'Decision trees require zero-mean features to split nodes', isCorrect: false },
        { text: 'Cross-validation deletes validation labels if scaled separately', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the bias-variance trade-off and describe how learning curves diagnose high bias versus high variance.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'High bias (underfitting) yields high training and validation error that plateau close together. High variance (overfitting) produces very low training error with a large generalization gap to validation error that narrows as more training samples are added.',
    },
    {
      statement: 'Compare Principal Component Analysis (PCA) with t-SNE for dimensionality reduction and visualization.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'PCA is a deterministic linear orthogonal projection preserving global variance and supporting out-of-sample transform. t-SNE is a non-linear probabilistic embedding preserving local neighborhood structure for 2D/3D visualization.',
    },
  ],
  'CIT 3203': [
    {
      statement: 'Which HTTP response header directive mitigates Cross-Site Scripting (XSS) by restricting allowed script origins?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Content-Security-Policy (CSP)', isCorrect: true },
        { text: 'Access-Control-Allow-Origin', isCorrect: false },
        { text: 'Cache-Control: no-store', isCorrect: false },
        { text: 'Accept-Encoding: gzip', isCorrect: false },
      ],
    },
    {
      statement: 'Which security flags protect session cookies against theft and cross-site request forgery? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'HttpOnly', isCorrect: true },
        { text: 'Secure', isCorrect: true },
        { text: 'SameSite=Strict or Lax', isCorrect: true },
        { text: 'Domain=*', isCorrect: false },
      ],
    },
    {
      statement: 'In RESTful API design, which HTTP methods are defined as idempotent by RFC 9110?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'GET, PUT, and DELETE', isCorrect: true },
        { text: 'POST and PATCH', isCorrect: false },
        { text: 'POST and CONNECT', isCorrect: false },
        { text: 'Only GET', isCorrect: false },
      ],
    },
    {
      statement: 'What is the primary architectural benefit of parameterized SQL queries (prepared statements)?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'User input is bound strictly as data literals rather than executable SQL syntax, preventing SQL injection', isCorrect: true },
        { text: 'They automatically encrypt database columns on disk', isCorrect: false },
        { text: 'They eliminate the need for database indexes', isCorrect: false },
        { text: 'They bypass connection pooling limits', isCorrect: false },
      ],
    },
    {
      statement: 'Explain how Cross-Origin Resource Sharing (CORS) preflight OPTIONS requests work and why browsers enforce Same-Origin Policy.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Same-Origin Policy isolates documents across origins so malicious sites cannot read authenticated responses. For non-simple requests, browsers send an OPTIONS preflight checking Access-Control-Allow-Origin, Methods, and Headers before dispatching the actual request.',
    },
    {
      statement: 'Compare Server-Side Rendering (SSR) with Client-Side Single-Page Applications (SPA) in terms of Time-to-First-Byte, SEO, and interactive latency.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'SSR renders complete HTML on the server for fast First Contentful Paint and crawler indexing, at higher server compute per request. SPAs load a JS bundle once and render transitions client-side with snappy subsequent navigation.',
    },
  ],
  'CCT 3204': [
    {
      statement: 'What is the primary purpose of a Watchdog Timer (WDT) in an embedded microcontroller system?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'To reset the processor automatically if firmware hangs and fails to periodically kick/refresh the timer', isCorrect: true },
        { text: 'To calibrate analog-to-digital converter reference voltage', isCorrect: false },
        { text: 'To generate high-speed USB clock pulses', isCorrect: false },
        { text: 'To encrypt flash memory pages', isCorrect: false },
      ],
    },
    {
      statement: 'Which communication buses are synchronous serial interfaces commonly used between microcontrollers and sensors? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'SPI (Serial Peripheral Interface)', isCorrect: true },
        { text: 'I2C (Inter-Integrated Circuit)', isCorrect: true },
        { text: 'UART (Asynchronous)', isCorrect: false },
        { text: 'CAN Bus', isCorrect: false },
      ],
    },
    {
      statement: 'Why must shared variables modified inside an Interrupt Service Routine (ISR) be declared with the volatile qualifier in C?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'To prevent the compiler from caching the variable in a CPU register and force fresh memory reads on every access', isCorrect: true },
        { text: 'To make multi-word writes atomic without disabling interrupts', isCorrect: false },
        { text: 'To allocate the variable in read-only flash memory', isCorrect: false },
        { text: 'To double the hardware clock speed', isCorrect: false },
      ],
    },
    {
      statement: 'How does Direct Memory Access (DMA) improve throughput in real-time embedded systems?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'It transfers blocks between peripherals and RAM autonomously without consuming CPU cycles per byte', isCorrect: true },
        { text: 'It replaces RAM with EEPROM storage', isCorrect: false },
        { text: 'It disables all hardware interrupts permanently', isCorrect: false },
        { text: 'It executes floating-point instructions inside GPIO pins', isCorrect: false },
      ],
    },
    {
      statement: 'Explain priority inversion in a Real-Time Operating System (RTOS) and how Priority Inheritance resolves it.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Priority inversion happens when a high-priority task waits on a mutex held by a low-priority task that is preempted by a medium-priority task. Priority inheritance temporarily elevates the low-priority mutex holder to the waiting high-priority level until it releases the lock.',
    },
    {
      statement: 'Compare memory-mapped I/O with port-mapped (isolated) I/O architectures in microprocessor design.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Memory-mapped I/O places peripheral registers in the standard memory address space so normal load/store instructions access them. Port-mapped I/O uses a separate address space and dedicated IN/OUT instructions.',
    },
  ],

  // =========================================================================
  // SCHOOL OF ENGINEERING AND ARCHITECTURE (SEA)
  // =========================================================================
  'EEE 3201': [
    {
      statement: 'According to Thévenin’s theorem, any linear bilateral two-terminal DC network can be replaced by which equivalent circuit?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'An independent voltage source Vth in series with an equivalent resistance Rth', isCorrect: true },
        { text: 'An independent current source In in series with an equivalent capacitance Cth', isCorrect: false },
        { text: 'Two parallel voltage sources with zero internal impedance', isCorrect: false },
        { text: 'A single ideal inductor with infinite reactance', isCorrect: false },
      ],
    },
    {
      statement: 'Which conditions hold at series RLC resonance? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Inductive reactance XL equals capacitive reactance XC', isCorrect: true },
        { text: 'Total circuit impedance Z is purely resistive and at its minimum (Z = R)', isCorrect: true },
        { text: 'Power factor is unity (cos φ = 1)', isCorrect: true },
        { text: 'Circuit current drops to zero', isCorrect: false },
      ],
    },
    {
      statement: 'For maximum power transfer from an AC source with complex internal impedance Zs = Rs + jXs to a variable load ZL, what must ZL equal?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'The complex conjugate of the source impedance (ZL = Rs - jXs)', isCorrect: true },
        { text: 'Zero ohms (short circuit)', isCorrect: false },
        { text: 'Twice the source resistance (2Rs)', isCorrect: false },
        { text: 'Purely inductive reactance (+jXs)', isCorrect: false },
      ],
    },
    {
      statement: 'Kirchhoff’s Current Law (KCL) at any lumped electrical node is a direct consequence of which fundamental physical conservation law?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Conservation of electric charge', isCorrect: true },
        { text: 'Conservation of angular momentum', isCorrect: false },
        { text: 'Faraday’s law of electromagnetic induction', isCorrect: false },
        { text: 'Second law of thermodynamics', isCorrect: false },
      ],
    },
    {
      statement: 'Derive the time-constant expression τ = RC for a charging series RC circuit and explain its physical significance at t = τ and t = 5τ.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Solving Vs = R(dq/dt) + q/C yields vC(t) = Vs(1 - e^(-t/RC)), where τ = RC. At t = τ the capacitor reaches 63.2% of Vs, and by t = 5τ it reaches 99.3%, considered steady-state.',
    },
    {
      statement: 'Compare Nodal Analysis and Mesh Analysis for solving multi-loop linear circuits and state when supernodes or supermeshes are required.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Nodal analysis applies KCL to find node voltages and requires a supernode when an independent or dependent voltage source connects two non-reference nodes. Mesh analysis applies KVL around planar loops and uses a supermesh when a current source lies between two meshes.',
    },
  ],
  'EEE 3302': [
    {
      statement: 'Why is electrical power transmitted over long distances at high voltages (e.g., 132 kV to 400 kV) in national grids?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Higher voltage reduces line current for a given power level, drastically lowering I²R copper losses and voltage drop', isCorrect: true },
        { text: 'High voltage eliminates inductive reactance on overhead ACSR conductors', isCorrect: false },
        { text: 'Transformers operate only above 100 kV', isCorrect: false },
        { text: 'Corona discharge vanishes at extra-high voltages', isCorrect: false },
      ],
    },
    {
      statement: 'Which fault types in a three-phase power system are classified as unsymmetrical faults? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Single Line-to-Ground (SLG) fault', isCorrect: true },
        { text: 'Line-to-Line (LL) fault', isCorrect: true },
        { text: 'Double Line-to-Ground (DLG) fault', isCorrect: true },
        { text: 'Balanced Three-Phase (LLL) fault', isCorrect: false },
      ],
    },
    {
      statement: 'What is the primary function of a Buchholz relay installed on an oil-immersed power transformer?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'To detect incipient internal winding faults via gas accumulation and sudden oil surge between the main tank and conservator', isCorrect: true },
        { text: 'To regulate secondary tap-changer voltage automatically', isCorrect: false },
        { text: 'To correct grid power factor during peak load', isCorrect: false },
        { text: 'To isolate overhead lightning surges on the HV bushing', isCorrect: false },
      ],
    },
    {
      statement: 'In per-unit (p.u.) power system analysis, how does the per-unit impedance of a two-winding transformer behave when referred to the HV versus LV side?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'It remains identical on both sides when base voltages follow the transformer turns ratio', isCorrect: true },
        { text: 'It increases by the square of the turns ratio on the LV side', isCorrect: false },
        { text: 'It becomes purely capacitive on the HV side', isCorrect: false },
        { text: 'It drops to zero in per-unit notation', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the principle of differential protection (Merz-Price scheme) for power transformers and how harmonic restraint prevents false tripping during magnetizing inrush.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Differential relays compare vector-compensated primary and secondary CT currents so internal faults produce non-zero spill current. Second-harmonic restraint blocks tripping during energization inrush, which is rich in 2nd-harmonic current unlike internal faults.',
    },
    {
      statement: 'Discuss methods of power factor correction in industrial installations and evaluate the economic and technical benefits.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Shunt capacitor banks or synchronous condensers supply leading reactive kVAR near inductive motor loads, reducing apparent kVA demand, feeder I²R losses, voltage regulation drop, and utility reactive power penalties.',
    },
  ],
  'EME 3201': [
    {
      statement: 'According to the First Law of Thermodynamics for a closed stationary system undergoing a process, what does ΔU = Q - W represent?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Change in internal energy equals net heat added to the system minus net work done by the system', isCorrect: true },
        { text: 'Entropy generation is always zero for real processes', isCorrect: false },
        { text: 'Enthalpy remains constant during adiabatic compression', isCorrect: false },
        { text: 'Work output can exceed heat input in a cyclic engine', isCorrect: false },
      ],
    },
    {
      statement: 'Which processes comprise the ideal Carnot heat engine cycle? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Reversible isothermal heat addition', isCorrect: true },
        { text: 'Reversible adiabatic (isentropic) expansion', isCorrect: true },
        { text: 'Reversible isothermal heat rejection', isCorrect: true },
        { text: 'Reversible adiabatic (isentropic) compression', isCorrect: true },
      ],
    },
    {
      statement: 'Which dimensionless number governs the transition from laminar to turbulent flow in internal pipe forced convection?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Reynolds Number (Re)', isCorrect: true },
        { text: 'Biot Number (Bi)', isCorrect: false },
        { text: 'Stefan-Boltzmann Constant', isCorrect: false },
        { text: 'Prandtl Number alone', isCorrect: false },
      ],
    },
    {
      statement: 'In steady-state one-dimensional heat conduction through a plane wall, Fourier’s Law states that heat flux is proportional to which quantity?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'The negative temperature gradient (-dT/dx) and thermal conductivity k', isCorrect: true },
        { text: 'The fourth power of absolute surface temperature (T⁴)', isCorrect: false },
        { text: 'The square of wall thickness (L²)', isCorrect: false },
        { text: 'Fluid kinematic viscosity', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the Clausius statement of the Second Law of Thermodynamics and derive the maximum thermal efficiency of a heat engine operating between TH and TL.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Clausius states that heat cannot spontaneously flow from a colder body to a hotter body without external work. For a reversible Carnot engine, Q_L/Q_H = T_L/T_H, giving maximum efficiency η_max = 1 - (T_L / T_H) in Kelvin.',
    },
    {
      statement: 'Compare counter-flow and parallel-flow double-pipe heat exchangers using Log Mean Temperature Difference (LMTD) effectiveness.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Counter-flow maintains a more uniform temperature gradient along the exchanger length, yielding a higher LMTD and allowing the cold fluid outlet temperature to exceed the hot fluid outlet temperature.',
    },
  ],
  'EME 3304': [
    {
      statement: 'Bernoulli’s equation along a streamline (P/ρg + v²/2g + z = constant) relies on which critical flow assumptions?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Steady, incompressible, inviscid (frictionless) flow with no shaft work or heat addition', isCorrect: true },
        { text: 'Highly compressible supersonic shock flow', isCorrect: false },
        { text: 'Unsteady turbulent boundary layer separation', isCorrect: false },
        { text: 'Non-Newtonian viscoelastic shear thickening', isCorrect: false },
      ],
    },
    {
      statement: 'Which phenomena cause major and minor head losses in pressurized pipe networks? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Viscous wall shear friction along straight pipe lengths (Darcy-Weisbach)', isCorrect: true },
        { text: 'Sudden expansions, contractions, bends, and partially closed valves', isCorrect: true },
        { text: 'Flow separation and eddy dissipation in fittings', isCorrect: true },
        { text: 'Static elevation head alone', isCorrect: false },
      ],
    },
    {
      statement: 'What condition triggers cavitation in a centrifugal pump impeller eye?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Local static fluid pressure drops below the liquid’s vapor pressure at operating temperature (NPSHa < NPSHr)', isCorrect: true },
        { text: 'Discharge valve is fully open at rated speed', isCorrect: false },
        { text: 'Suction pipe diameter exceeds discharge pipe diameter', isCorrect: false },
        { text: 'Fluid temperature approaches freezing point', isCorrect: false },
      ],
    },
    {
      statement: 'Which hydraulic turbine type is best suited for high-head (> 300 m), low-flow hydroelectric installations?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Pelton impulse turbine', isCorrect: true },
        { text: 'Kaplan propeller reaction turbine', isCorrect: false },
        { text: 'Archimedes screw turbine', isCorrect: false },
        { text: 'Cross-flow Banki turbine', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the Reynolds Transport Theorem and show how it links Lagrangian system conservation laws to Eulerian control volumes.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Reynolds Transport Theorem relates the time rate of change of an extensive property B of a system to the rate of change inside a fixed control volume plus the net flux of B crossing the control surface.',
    },
    {
      statement: 'Describe water hammer in long penstocks and outline engineering surge-protection measures used to mitigate transient overpressures.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Rapid valve closure converts fluid kinetic energy into acoustic pressure waves traveling at wave speed c (ΔP = ρ c Δv). Mitigation includes surge tanks, air vessels, pressure-relief valves, and staged slow valve closure.',
    },
  ],
  'ECE 3202': [
    {
      statement: 'Why is steel reinforcement placed primarily in the tensile zone of a simply supported reinforced concrete beam?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Concrete is strong in compression but weak and brittle in tension, whereas steel rebar carries tensile bending stresses', isCorrect: true },
        { text: 'Steel lowers the self-weight of the beam below timber', isCorrect: false },
        { text: 'Concrete cannot cure without internal steel bars', isCorrect: false },
        { text: 'Steel eliminates shear forces at the supports', isCorrect: false },
      ],
    },
    {
      statement: 'Which limit states must be verified under Eurocode 2 / BS 8110 structural concrete design? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Ultimate Limit State (ULS) for bending, shear, and axial collapse', isCorrect: true },
        { text: 'Serviceability Limit State (SLS) for deflection and crack width control', isCorrect: true },
        { text: 'Durability and minimum concrete cover requirements', isCorrect: true },
        { text: 'Architectural interior paint color selection', isCorrect: false },
      ],
    },
    {
      statement: 'What is the structural purpose of vertical shear links (stirrups) in reinforced concrete beams?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'To resist diagonal tension cracks caused by shear forces and confine longitudinal compression bars against buckling', isCorrect: true },
        { text: 'To increase mid-span sagging bending moment', isCorrect: false },
        { text: 'To reduce cement hydration heat', isCorrect: false },
        { text: 'To replace foundation pad footings', isCorrect: false },
      ],
    },
    {
      statement: 'In a statically indeterminate beam or frame, what characterizes the structure mathematically?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'The number of unknown support reactions and internal forces exceeds the available static equilibrium equations', isCorrect: true },
        { text: 'The structure collapses under any asymmetric load', isCorrect: false },
        { text: 'Bending moments are zero across all spans', isCorrect: false },
        { text: 'Material Young’s modulus is infinite', isCorrect: false },
      ],
    },
    {
      statement: 'Distinguish between under-reinforced and over-reinforced concrete sections at Ultimate Limit State and explain why codes mandate ductile under-reinforced failure.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'In an under-reinforced section, tension steel yields first, producing large visible deflections and cracking before concrete crushes. Over-reinforced sections fail suddenly by explosive concrete compression crushing without warning.',
    },
    {
      statement: 'Explain the Moment Distribution Method (Hardy Cross) for analyzing continuous beams, defining stiffness factor, distribution factor, and carry-over factor.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Fixed-end moments are iteratively balanced at joints according to member relative flexural stiffness (4EI/L for far-end fixed) via distribution factors, transmitting half the balancing moment (carry-over factor = 0.5) to the far fixed support.',
    },
  ],

  // =========================================================================
  // SCHOOL OF BUSINESS AND ECONOMICS (SBE)
  // =========================================================================
  'BFC 3201': [
    {
      statement: 'Under IFRS 15 (Revenue from Contracts with Customers), when is revenue recognized by a reporting entity?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'When (or as) the entity satisfies a performance obligation by transferring control of a promised good or service to the customer', isCorrect: true },
        { text: 'Immediately upon signing a non-binding letter of intent', isCorrect: false },
        { text: 'Only when physical cash clears the bank account regardless of delivery', isCorrect: false },
        { text: 'At the end of the fiscal year for all multi-year contracts', isCorrect: false },
      ],
    },
    {
      statement: 'Which financial statements form a complete set under IAS 1 (Presentation of Financial Statements)? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Statement of Financial Position (Balance Sheet)', isCorrect: true },
        { text: 'Statement of Profit or Loss and Other Comprehensive Income', isCorrect: true },
        { text: 'Statement of Changes in Equity and Statement of Cash Flows', isCorrect: true },
        { text: 'Internal Marketing Campaign Schedule', isCorrect: false },
      ],
    },
    {
      statement: 'Under IAS 2 (Inventories), how must closing inventory be measured on the Statement of Financial Position?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'At the lower of Cost and Net Realizable Value (NRV)', isCorrect: true },
        { text: 'At historical replacement cost plus expected profit margin', isCorrect: false },
        { text: 'Using LIFO valuation in all IFRS jurisdictions', isCorrect: false },
        { text: 'At gross selling price before trade discounts', isCorrect: false },
      ],
    },
    {
      statement: 'Which financial ratio best measures a firm’s immediate short-term liquidity excluding inventories?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Acid-Test (Quick) Ratio = (Current Assets - Inventory) / Current Liabilities', isCorrect: true },
        { text: 'Debt-to-Equity Ratio', isCorrect: false },
        { text: 'Return on Capital Employed (ROCE)', isCorrect: false },
        { text: 'Asset Turnover Ratio', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the accrual basis of accounting and illustrate how prepaid expenses and accrued revenues are adjusted at year-end.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Accrual accounting recognizes transactions in the period earned or incurred rather than when cash moves. Prepaid expenses are initially recorded as assets and expensed as consumed; accrued revenues are recognized as receivables when earned prior to billing.',
    },
    {
      statement: 'Compare the straight-line and reducing-balance depreciation methods under IAS 16 and discuss their impact on reported profit over an asset’s useful life.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Straight-line allocates equal annual depreciation expense, yielding stable profits. Reducing-balance charges higher depreciation in early years and lower charges later, matching assets whose productivity declines rapidly.',
    },
  ],
  'BFC 3302': [
    {
      statement: 'In capital budgeting, when should a mutually exclusive project be accepted under the Net Present Value (NPV) decision rule?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'When NPV > 0 and its NPV exceeds that of all competing mutually exclusive alternatives', isCorrect: true },
        { text: 'Whenever its payback period exceeds five years', isCorrect: false },
        { text: 'Whenever IRR is less than the Weighted Average Cost of Capital (WACC)', isCorrect: false },
        { text: 'When accounting profit is positive ignoring time value of money', isCorrect: false },
      ],
    },
    {
      statement: 'Which components are included in computing a firm’s Weighted Average Cost of Capital (WACC)? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'After-tax cost of debt Kd(1 - T)', isCorrect: true },
        { text: 'Cost of ordinary equity Ke (e.g., via CAPM)', isCorrect: true },
        { text: 'Market-value weights of debt and equity in the capital structure', isCorrect: true },
        { text: 'Historical sunk R&D expenditures', isCorrect: false },
      ],
    },
    {
      statement: 'According to the Capital Asset Pricing Model (CAPM), which risk component is priced in expected asset returns?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Systematic (non-diversifiable market) risk measured by Beta (β)', isCorrect: true },
        { text: 'Unsystematic firm-specific strike risk', isCorrect: false },
        { text: 'Zero-variance risk-free return only', isCorrect: false },
        { text: 'Historical book-value depreciation', isCorrect: false },
      ],
    },
    {
      statement: 'Why is NPV theoretically superior to Internal Rate of Return (IRR) when evaluating projects with non-conventional cash flows?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Non-conventional cash flows with multiple sign changes can yield multiple IRRs, whereas NPV discounts all cash flows consistently at WACC', isCorrect: true },
        { text: 'IRR ignores cash flows occurring after year two', isCorrect: false },
        { text: 'NPV does not require an estimate of the discount rate', isCorrect: false },
        { text: 'IRR always produces negative values for profitable projects', isCorrect: false },
      ],
    },
    {
      statement: 'Explain Modigliani and Miller’s Proposition I & II with corporate taxes and discuss how financial distress costs create an optimal trade-off capital structure.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'With corporate taxes, interest tax shields increase leveraged firm value (VL = VU + TcD). Trade-off theory balances marginal interest tax shield benefits against rising direct and indirect bankruptcy/agency costs at high debt ratios.',
    },
    {
      statement: 'Analyze working capital management strategies, explaining the Cash Conversion Cycle (CCC) and liquidity-profitability trade-offs.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'CCC = Inventory Conversion Period + Receivables Collection Period - Payables Deferral Period. Shortening CCC frees liquidity and lowers financing costs, whereas overly aggressive credit tightening can reduce sales revenue.',
    },
  ],
  'BEC 3204': [
    {
      statement: 'In the IS-LM macroeconomic framework, an expansionary monetary policy (open-market bond purchase) shifts which curve and in what direction?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'The LM curve shifts downward/to the right, lowering interest rates and stimulating investment output', isCorrect: true },
        { text: 'The IS curve shifts leftward, raising equilibrium interest rates', isCorrect: false },
        { text: 'Both IS and LM remain completely unchanged', isCorrect: false },
        { text: 'Long-run aggregate supply shifts vertically downward', isCorrect: false },
      ],
    },
    {
      statement: 'Which Gauss-Markov assumptions are required for Ordinary Least Squares (OLS) estimators to be Best Linear Unbiased Estimators (BLUE)? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Zero conditional mean of the error term E(u | X) = 0', isCorrect: true },
        { text: 'Homoscedasticity: constant error variance Var(u | X) = σ²', isCorrect: true },
        { text: 'No perfect multicollinearity among explanatory variables', isCorrect: true },
        { text: 'Dependent variable must strictly be binary (0 or 1)', isCorrect: false },
      ],
    },
    {
      statement: 'What econometric consequence arises when heteroscedasticity is present in an OLS regression model?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'OLS coefficient estimates remain unbiased and consistent, but standard errors are biased, invalidating t- and F-tests', isCorrect: true },
        { text: 'OLS slope coefficients become severely biased toward zero', isCorrect: false },
        { text: 'R-squared automatically equals 1.0', isCorrect: false },
        { text: 'Sample size drops by half', isCorrect: false },
      ],
    },
    {
      statement: 'In an open economy with perfect capital mobility under flexible exchange rates (Mundell-Fleming model), which policy is most effective at raising output?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Monetary policy, because lower interest rates induce capital outflows, currency depreciation, and higher net exports', isCorrect: true },
        { text: 'Fiscal expansion alone, which has zero crowding-out effect', isCorrect: false },
        { text: 'Fixed exchange rate pegging without central bank reserves', isCorrect: false },
        { text: 'Import tariffs with fixed money supply', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the endogeneity problem caused by omitted variable bias in regression analysis and show how Instrumental Variables (2SLS) resolves it.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Omitting a variable correlated with both regressor X and outcome Y violates E(u|X)=0, biasing β_OLS. A valid instrument Z must satisfy relevance Cov(Z,X)≠0 and exogeneity Cov(Z,u)=0 so 2SLS isolates exogenous variation in X.',
    },
    {
      statement: 'Discuss how a central bank uses inflation targeting and Taylor-rule interest rate adjustments to anchor inflation expectations.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Under inflation targeting, the central bank adjusts its policy rate more than one-for-one with inflation deviations (Taylor principle) and communicates a credible target band, stabilizing wage and price setting.',
    },
  ],

  // =========================================================================
  // SCHOOL OF PURE AND APPLIED SCIENCES (SPAS)
  // =========================================================================
  'SMA 3201': [
    {
      statement: 'An n × n square matrix A is invertible (non-singular) if and only if which condition holds?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'det(A) ≠ 0 and rank(A) = n', isCorrect: true },
        { text: 'All diagonal entries of A equal zero', isCorrect: false },
        { text: 'A is symmetric (A = Aᵀ)', isCorrect: false },
        { text: 'The null space of A has dimension n', isCorrect: false },
      ],
    },
    {
      statement: 'Which properties hold for a real symmetric n × n matrix A (A = Aᵀ)? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'All eigenvalues of A are real numbers', isCorrect: true },
        { text: 'Eigenvectors corresponding to distinct eigenvalues are orthogonal', isCorrect: true },
        { text: 'A is orthogonally diagonalizable (A = QΛQᵀ)', isCorrect: true },
        { text: 'All eigenvalues must be strictly negative', isCorrect: false },
      ],
    },
    {
      statement: 'By the Rank-Nullity Theorem, for a linear transformation T: ℝ⁵ → ℝ³ with rank(T) = 3, what is dim(ker(T))?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: '2', isCorrect: true },
        { text: '3', isCorrect: false },
        { text: '5', isCorrect: false },
        { text: '0', isCorrect: false },
      ],
    },
    {
      statement: 'What does the Gram-Schmidt process construct from a linearly independent set of vectors in an inner product space?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'An orthonormal basis spanning the exact same subspace', isCorrect: true },
        { text: 'The characteristic polynomial of a matrix', isCorrect: false },
        { text: 'A lower-triangular LU factorization', isCorrect: false },
        { text: 'The Jordan canonical form of a defective matrix', isCorrect: false },
      ],
    },
    {
      statement: 'State the three axioms defining a subspace W of a vector space V and prove that the kernel (null space) of a linear map T: V → U is always a subspace of V.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'A subspace must contain 0_V and be closed under vector addition and scalar multiplication. Since T(0)=0, and for u,v ∈ ker(T), T(u+v)=T(u)+T(v)=0 and T(cu)=cT(u)=0, ker(T) is a subspace.',
    },
    {
      statement: 'Explain Singular Value Decomposition (SVD: A = UΣVᵀ) and describe its application to least-squares approximation and low-rank matrix compression.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'SVD factors any m×n matrix into orthogonal matrices U, V and non-negative diagonal singular values Σ. Truncating small singular values yields the best rank-k Frobenius/spectral approximation (Eckart-Young theorem).',
    },
  ],
  'SMA 3302': [
    {
      statement: 'According to the Central Limit Theorem (CLT), what is the limiting distribution of the standardized sample mean √n(X̄ - μ)/σ for i.i.d. random variables with finite variance σ²?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Standard Normal distribution N(0, 1)', isCorrect: true },
        { text: 'Uniform distribution U(0, 1)', isCorrect: false },
        { text: 'Exponential distribution Exp(1)', isCorrect: false },
        { text: 'Cauchy distribution', isCorrect: false },
      ],
    },
    {
      statement: 'Which defining properties characterize a homogeneous Poisson process {N(t), t ≥ 0} with rate λ > 0? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'N(0) = 0 and independent increments over disjoint intervals', isCorrect: true },
        { text: 'Number of arrivals in an interval of length t follows Poisson(λt)', isCorrect: true },
        { text: 'Inter-arrival times are i.i.d. Exponential(λ) random variables', isCorrect: true },
        { text: 'Arrivals occur in deterministic fixed periodic bursts', isCorrect: false },
      ],
    },
    {
      statement: 'In a discrete-time Markov Chain, what does the Markov (memoryless) property state?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'P(X_{n+1} = j | X_n = i, X_{n-1}, ..., X_0) = P(X_{n+1} = j | X_n = i)', isCorrect: true },
        { text: 'Future states depend equally on the entire historical trajectory', isCorrect: false },
        { text: 'All transition probabilities must equal 1/N', isCorrect: false },
        { text: 'Every state is absorbing', isCorrect: false },
      ],
    },
    {
      statement: 'By Bayes’ Theorem, how is the posterior probability P(A | B) expressed when P(B) > 0?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'P(B | A) · P(A) / P(B)', isCorrect: true },
        { text: 'P(A) + P(B) - P(A ∩ B)', isCorrect: false },
        { text: 'P(A) · P(B)', isCorrect: false },
        { text: 'P(A | Bᶜ) / P(B)', isCorrect: false },
      ],
    },
    {
      statement: 'Distinguish between convergence in probability (Weak Law of Large Numbers) and almost sure convergence (Strong Law of Large Numbers).',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Convergence in probability requires P(|X_n - X| > ε) → 0 as n → ∞, allowing rare large deviations infinitely often. Almost sure convergence requires P(lim_{n→∞} X_n = X) = 1 along sample paths.',
    },
    {
      statement: 'Explain irreducible, aperiodic, and positive recurrent states in finite Markov chains and state the condition for a unique stationary distribution π = πP.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'An irreducible chain communicates between all states, and aperiodicity ensures gcd of return times is 1. Every finite irreducible positive-recurrent Markov chain admits a unique stationary distribution π satisfying πP = π and Σπ_i = 1.',
    },
  ],
  'SAS 3301': [
    {
      statement: 'In life contingencies, what does the standard actuarial symbol q_x denote?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'The probability that a life aged x dies within one year (before reaching age x + 1)', isCorrect: true },
        { text: 'The probability that a life aged x survives at least x years', isCorrect: false },
        { text: 'The force of interest compounded continuously', isCorrect: false },
        { text: 'The annual expense loading factor on a term policy', isCorrect: false },
      ],
    },
    {
      statement: 'Which components determine the Equivalence Principle for calculating net level premiums in life insurance? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Expected present value (EPV) of future insurance benefits', isCorrect: true },
        { text: 'Expected present value (EPV) of future net premium inflows', isCorrect: true },
        { text: 'Setting E[Loss at Issue] = EPV(Benefits) - EPV(Premiums) = 0', isCorrect: true },
        { text: 'Ignoring mortality tables and interest discounting', isCorrect: false },
      ],
    },
    {
      statement: 'How is the continuous force of mortality μ_x defined in terms of the survival function S(x) = P(T_0 > x)?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'μ_x = -S′(x) / S(x) = -d/dx [ln S(x)]', isCorrect: true },
        { text: 'μ_x = S(x) + S′(x)', isCorrect: false },
        { text: 'μ_x = 1 - S(x)', isCorrect: false },
        { text: 'μ_x = ∫ S(t) dt', isCorrect: false },
      ],
    },
    {
      statement: 'What is the fundamental identity connecting a whole life assurance factor Ā_x and a continuous whole life annuity factor ā_x at force of interest δ?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Ā_x + δ · ā_x = 1', isCorrect: true },
        { text: 'Ā_x - δ · ā_x = 0', isCorrect: false },
        { text: 'Ā_x · ā_x = δ', isCorrect: false },
        { text: 'Ā_x + ā_x = 1 + δ', isCorrect: false },
      ],
    },
    {
      statement: 'Derive the recursive formula for prospective policy reserves (_tV) and explain why insurers hold positive reserves on level-premium whole life policies.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        '(_tV + P)(1 + i) = q_{x+t}(1) + p_{x+t} · _{t+1}V. Because mortality risk increases with age while level premiums stay constant, early excess premiums build reserves to fund higher late-life claim costs.',
    },
    {
      statement: 'Compare Makeham’s law of mortality (μ_x = A + Bc^x) with Gompertz’s law and explain their empirical fit to adult human mortality.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Gompertz models exponential senescence (Bc^x), while Makeham adds an age-independent accident hazard constant A, improving actuarial graduation across young and middle adult ages.',
    },
  ],

  // =========================================================================
  // SCHOOL OF HEALTH SCIENCES (SHS)
  // =========================================================================
  'HPH 3201': [
    {
      statement: 'Which epidemiological measure is most appropriate for estimating the risk of developing a disease in a prospective cohort study?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Relative Risk (Risk Ratio = Incidence in Exposed / Incidence in Unexposed)', isCorrect: true },
        { text: 'Point Prevalence alone', isCorrect: false },
        { text: 'Case Fatality Rate', isCorrect: false },
        { text: 'Sensitivity of a screening test', isCorrect: false },
      ],
    },
    {
      statement: 'Which criteria belong to the Bradford Hill framework for assessing causal inference in observational epidemiology? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Temporality (exposure precedes outcome)', isCorrect: true },
        { text: 'Biological gradient (dose-response relationship)', isCorrect: true },
        { text: 'Strength and consistency of association', isCorrect: true },
        { text: 'P-value exceeding 0.50', isCorrect: false },
      ],
    },
    {
      statement: 'How is the Positive Predictive Value (PPV) of a diagnostic screening test affected when disease prevalence in the tested population decreases?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'PPV decreases because false positives represent a larger share of all positive test results', isCorrect: true },
        { text: 'PPV increases toward 100%', isCorrect: false },
        { text: 'PPV remains completely independent of disease prevalence', isCorrect: false },
        { text: 'Test sensitivity drops to zero', isCorrect: false },
      ],
    },
    {
      statement: 'What distinguishes a confounder from an effect modifier in epidemiologic data analysis?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Confounding is a bias that should be controlled/adjusted for, whereas effect modification is a true biological difference across strata that should be reported separately', isCorrect: true },
        { text: 'Effect modification is caused solely by measurement error', isCorrect: false },
        { text: 'Confounding only occurs in randomized controlled trials', isCorrect: false },
        { text: 'Both terms describe identical statistical artifacts', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the distinction between Incidence Rate (person-time) and Cumulative Incidence, and show how each is computed during an outbreak investigation.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Cumulative incidence divides new cases by the initial disease-free population at risk over a fixed period. Incidence rate divides new cases by total disease-free person-time at risk, accounting for staggered entry and loss to follow-up.',
    },
    {
      statement: 'Compare Case-Control studies with Randomized Controlled Trials (RCTs) regarding recall bias, confounding control, and suitability for rare diseases.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Case-control studies start from outcome status and are efficient for rare diseases, but are vulnerable to recall and selection bias. RCTs randomize exposure allocation to balance both measured and unmeasured confounders.',
    },
  ],
  'HPH 3303': [
    {
      statement: 'In the NIOSH Hierarchy of Controls for occupational hazards, which intervention sits at the top as the most effective control measure?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Elimination (physically removing the hazard from the workplace)', isCorrect: true },
        { text: 'Personal Protective Equipment (PPE)', isCorrect: false },
        { text: 'Administrative shift rotation', isCorrect: false },
        { text: 'Warning signage alone', isCorrect: false },
      ],
    },
    {
      statement: 'Which parameters are critical indicators of organic and microbial contamination in drinking water quality surveillance? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Escherichia coli / thermotolerant coliform count per 100 mL', isCorrect: true },
        { text: 'Biochemical Oxygen Demand (BOD5) and Dissolved Oxygen', isCorrect: true },
        { text: 'Turbidity (NTU) and free residual chlorine', isCorrect: true },
        { text: 'Ambient barometric altitude only', isCorrect: false },
      ],
    },
    {
      statement: 'What does the Time-Weighted Average (TWA) Threshold Limit Value (TLV) represent in industrial hygiene?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'The airborne concentration averaged over an 8-hour workday and 40-hour workweek to which nearly all workers may be repeatedly exposed without adverse effect', isCorrect: true },
        { text: 'The instantaneous lethal concentration causing immediate collapse', isCorrect: false },
        { text: 'The maximum permissible noise level inside an ICU', isCorrect: false },
        { text: 'The minimum ventilation rate in residential bedrooms', isCorrect: false },
      ],
    },
    {
      statement: 'Which vector-borne disease control strategy targets larval breeding habitats through environmental modification and larviciding?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Integrated Vector Management (IVM) source reduction', isCorrect: true },
        { text: 'Post-exposure antibiotic prophylaxis', isCorrect: false },
        { text: 'Cold-chain vaccine storage', isCorrect: false },
        { text: 'Occupational audiometry screening', isCorrect: false },
      ],
    },
    {
      statement: 'Outline the four core steps of Environmental Health Risk Assessment (Hazard Identification, Dose-Response, Exposure Assessment, Risk Characterization).',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Hazard identification determines adverse health effects of an agent; dose-response quantifies toxicity across exposure levels; exposure assessment estimates population intake/duration; risk characterization integrates these to estimate excess disease burden and uncertainty.',
    },
    {
      statement: 'Describe biomedical waste segregation and safe disposal protocols required in healthcare facilities to prevent nosocomial and community infections.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Waste is segregated at point of generation into color-coded bins (yellow for infectious, red for pathological/sharps in puncture-proof boxes, black for general waste), followed by autoclaving, high-temperature incineration, or lined ash pits.',
    },
  ],
  'HNS 3202': [
    {
      statement: 'In acute Diabetic Ketoacidosis (DKA) management, what is the immediate first-line physiological priority upon emergency admission?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Isotonic intravenous fluid resuscitation (0.9% NaCl) to restore intravascular volume and renal perfusion before/alongside insulin and potassium monitoring', isCorrect: true },
        { text: 'Immediate subcutaneous long-acting basal insulin without fluid replacement', isCorrect: false },
        { text: 'High-dose oral sulfonylurea administration', isCorrect: false },
        { text: 'Fluid restriction to prevent hypernatremia', isCorrect: false },
      ],
    },
    {
      statement: 'Which clinical findings constitute Beck’s triad in acute cardiac tamponade? (Select all that apply)',
      type: QuestionType.MULTIPLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Hypotension (narrowed pulse pressure)', isCorrect: true },
        { text: 'Jugular venous distension (elevated JVP)', isCorrect: true },
        { text: 'Muffled / distant heart sounds', isCorrect: true },
        { text: 'Bounding wide pulse pressure with hyperthermia', isCorrect: false },
      ],
    },
    {
      statement: 'Why must serum potassium (K⁺) be verified before initiating continuous IV regular insulin infusion in DKA?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Insulin drives extracellular potassium into cells, which can precipitate life-threatening hypokalemia and cardiac arrhythmias', isCorrect: true },
        { text: 'Insulin causes acute hyperkalemic arrest', isCorrect: false },
        { text: 'Potassium neutralizes IV normal saline', isCorrect: false },
        { text: 'Insulin cannot bind receptors when potassium is normal', isCorrect: false },
      ],
    },
    {
      statement: 'In sepsis management (Surviving Sepsis Campaign), what is the primary diagnostic and prognostic role of serial serum lactate measurement?',
      type: QuestionType.SINGLE_CHOICE,
      marks: 5,
      options: [
        { text: 'Elevated lactate reflects cellular hypoperfusion and anaerobic metabolism, guiding resuscitation adequacy', isCorrect: true },
        { text: 'Lactate directly identifies bacterial antibiotic susceptibility', isCorrect: false },
        { text: 'Normal lactate rules out all viral infections', isCorrect: false },
        { text: 'Lactate measures glomerular filtration rate', isCorrect: false },
      ],
    },
    {
      statement: 'Explain the pathophysiology of left-sided versus right-sided congestive heart failure and link each to its hallmark clinical manifestations.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Left ventricular failure backs pressure into pulmonary veins, causing pulmonary edema, dyspnea, orthopnea, and bibasilar crackles. Right ventricular failure raises systemic venous pressure, causing JVD, hepatomegaly, ascites, and pitting peripheral edema.',
    },
    {
      statement: 'Describe the nursing assessment and immediate airway-breathing-circulation (ABCDE) interventions for a post-operative patient developing acute pulmonary embolism.',
      type: QuestionType.TEXT,
      marks: 10,
      options: [],
      sampleWrittenAnswer:
        'Assess airway patency, administer high-flow supplemental oxygen for hypoxemia, establish IV access with continuous ECG/SpO2 monitoring, elevate head of bed, obtain STAT ABGs/CTPA, and prepare therapeutic anticoagulation.',
    },
  ],
};

async function main() {
  const institutionName =
    process.env.SEED_INSTITUTION_NAME || 'Meru University of Science and Technology';
  const institutionSlug = process.env.INSTITUTION_SLUG || 'examguard-institution';
  const emailDomain = process.env.SEED_INSTITUTION_EMAIL_DOMAIN || 'must.ac.ke';
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@must.ac.ke').toLowerCase();
  const adminPassword =
    process.env.SEED_ADMIN_PASSWORD && process.env.SEED_ADMIN_PASSWORD.length >= 12
      ? process.env.SEED_ADMIN_PASSWORD
      : 'Admin@MUST2026!';
  const demoPassword = process.env.SEED_DEMO_PASSWORD || 'ExamGuard@2026';

  const [adminPasswordHash, demoPasswordHash] = await Promise.all([
    bcrypt.hash(adminPassword, 12),
    bcrypt.hash(demoPassword, 12),
  ]);

  // 1. Institution
  const institution = await safeUpsert(prisma.institution, {
    where: { slug: institutionSlug },
    update: {
      name: institutionName,
      emailDomain,
      isActive: true,
    },
    create: {
      id: deterministicUuid(`institution:${institutionSlug}`),
      name: institutionName,
      slug: institutionSlug,
      emailDomain,
      isActive: true,
    },
  });

  // 2. Administrator (Active, no manual approval needed)
  await safeUpsert(prisma.user, {
    where: { email: adminEmail },
    update: {
      fullName: 'MUST System Administrator',
      role: Role.ADMIN,
      status: AccountStatus.ACTIVE,
      institutionId: institution.id,
      emailVerifiedAt: new Date(),
    },
    create: {
      id: deterministicUuid(`user:admin:${adminEmail}`),
      institutionId: institution.id,
      email: adminEmail,
      fullName: 'MUST System Administrator',
      passwordHash: adminPasswordHash,
      phoneNumber: '+254712000100',
      role: Role.ADMIN,
      status: AccountStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });

  // 3. Academic Year & Semesters (2026/2027)
  const now = new Date();
  const yearStart = new Date('2026-09-01T00:00:00.000Z');
  const yearEnd = new Date('2027-08-31T23:59:59.999Z');
  const sem1Start = new Date('2026-09-01T00:00:00.000Z');
  const sem1End = new Date('2027-01-31T23:59:59.999Z');
  const sem2Start = new Date('2027-02-01T00:00:00.000Z');
  const sem2End = new Date('2027-06-30T23:59:59.999Z');

  await prisma.academicYear.updateMany({
    where: { institutionId: institution.id },
    data: { isCurrent: false },
  });

  const academicYear = await safeUpsert(prisma.academicYear, {
    where: {
      institutionId_name: {
        institutionId: institution.id,
        name: '2026/2027',
      },
    },
    update: { startsAt: yearStart, endsAt: yearEnd, isCurrent: true },
    create: {
      id: deterministicUuid('ay:2026-2027'),
      institutionId: institution.id,
      name: '2026/2027',
      startsAt: yearStart,
      endsAt: yearEnd,
      isCurrent: true,
    },
  });

  const semester1 = await safeUpsert(prisma.semester, {
    where: {
      academicYearId_name: {
        academicYearId: academicYear.id,
        name: 'Semester 1',
      },
    },
    update: { startsAt: sem1Start, endsAt: sem1End },
    create: {
      id: deterministicUuid('sem:2026-2027:1'),
      academicYearId: academicYear.id,
      name: 'Semester 1',
      startsAt: sem1Start,
      endsAt: sem1End,
    },
  });

  const semester2 = await safeUpsert(prisma.semester, {
    where: {
      academicYearId_name: {
        academicYearId: academicYear.id,
        name: 'Semester 2',
      },
    },
    update: { startsAt: sem2Start, endsAt: sem2End },
    create: {
      id: deterministicUuid('sem:2026-2027:2'),
      academicYearId: academicYear.id,
      name: 'Semester 2',
      startsAt: sem2Start,
      endsAt: sem2End,
    },
  });

  // 4. Schools at Meru University of Science and Technology (5 Schools)
  const schoolSpecs = [
    { code: 'SCI', name: 'School of Computing and Informatics' },
    { code: 'SEA', name: 'School of Engineering and Architecture' },
    { code: 'SBE', name: 'School of Business and Economics' },
    { code: 'SPAS', name: 'School of Pure and Applied Sciences' },
    { code: 'SHS', name: 'School of Health Sciences' },
  ];

  const schoolsByCode = new Map<string, { id: string; code: string; name: string }>();
  for (const s of schoolSpecs) {
    const school = await safeUpsert(prisma.school, {
      where: {
        institutionId_name: {
          institutionId: institution.id,
          name: s.name,
        },
      },
      altWhere: { institutionId: institution.id, code: s.code },
      update: { code: s.code },
      create: {
        id: deterministicUuid(`school:${s.code}`),
        institutionId: institution.id,
        name: s.name,
        code: s.code,
      },
    });
    schoolsByCode.set(s.code, { id: school.id, code: s.code, name: school.name });
  }

  // 5. Real MUST Programmes (Courses) across all 5 schools
  const programmeSpecs = [
    // School of Computing and Informatics (SCI)
    { code: 'CT201', name: 'Bachelor of Science in Computer Science', schoolCode: 'SCI' },
    { code: 'CT202', name: 'Bachelor of Science in Computer Technology', schoolCode: 'SCI' },
    { code: 'CT203', name: 'Bachelor of Science in Information Technology', schoolCode: 'SCI' },
    { code: 'CT204', name: 'Bachelor of Science in Data Science', schoolCode: 'SCI' },
    { code: 'CT206', name: 'Bachelor of Science in Computer Security and Forensics', schoolCode: 'SCI' },

    // School of Engineering and Architecture (SEA)
    { code: 'EG201', name: 'Bachelor of Technology in Civil Engineering', schoolCode: 'SEA' },
    { code: 'EG202', name: 'Bachelor of Technology in Mechanical Engineering', schoolCode: 'SEA' },
    { code: 'EG209', name: 'Bachelor of Technology in Electrical and Electronic Engineering', schoolCode: 'SEA' },

    // School of Business and Economics (SBE)
    { code: 'BS203', name: 'Bachelor of Commerce (Finance and Accounting)', schoolCode: 'SBE' },
    { code: 'BS207', name: 'Bachelor of Science in Economics', schoolCode: 'SBE' },

    // School of Pure and Applied Sciences (SPAS)
    { code: 'SC204', name: 'Bachelor of Science in Actuarial Science', schoolCode: 'SPAS' },
    { code: 'SC205', name: 'Bachelor of Science in Mathematics and Computer Science', schoolCode: 'SPAS' },

    // School of Health Sciences (SHS)
    { code: 'HS201', name: 'Bachelor of Science in Public Health', schoolCode: 'SHS' },
    { code: 'NS201', name: 'Bachelor of Science in Nursing', schoolCode: 'SHS' },
  ];

  const programmesByCode = new Map<string, { id: string; code: string; name: string; schoolId: string; schoolCode: string }>();
  for (const spec of programmeSpecs) {
    const school = schoolsByCode.get(spec.schoolCode)!;
    const prog = await safeUpsert(prisma.programme, {
      where: {
        schoolId_name: {
          schoolId: school.id,
          name: spec.name,
        },
      },
      update: { code: spec.code, schoolId: school.id },
      create: {
        id: deterministicUuid(`programme:${spec.code}`),
        institutionId: institution.id,
        schoolId: school.id,
        name: spec.name,
        code: spec.code,
      },
    });
    programmesByCode.set(spec.code, {
      id: prog.id,
      code: spec.code,
      name: prog.name,
      schoolId: school.id,
      schoolCode: spec.schoolCode,
    });
  }

  // 6. Real MUST Units across all 5 schools
  const unitSpecs = [
    // SCI Units (Years 1, 2, 3 & 4 — Semesters 1 & 2)
    { code: 'CCS 3101', name: 'Introduction to Computer Systems and Architecture', description: 'Number systems, Boolean logic, CPU instruction cycle, memory hierarchy and I/O interfaces.' },
    { code: 'CCS 3102', name: 'Structured Programming in C', description: 'Control structures, functions, pointers, dynamic memory allocation and file I/O in C.' },
    { code: 'CCS 3103', name: 'Object Oriented Programming I', description: 'Classes, encapsulation, inheritance, polymorphism, exception handling and collections.' },
    { code: 'CCS 3104', name: 'Discrete Structures and Logic', description: 'Propositional and predicate logic, set theory, combinatorics, relations and graph fundamentals.' },
    { code: 'CCS 3201', name: 'Data Structures and Algorithms', description: 'Asymptotic complexity, trees, graphs, hashing, sorting and dynamic programming.' },
    { code: 'CCS 3202', name: 'Object Oriented Programming II', description: 'Advanced Java design patterns, SOLID principles, generics, streams and concurrency.' },
    { code: 'CCS 3205', name: 'Software Engineering Principles', description: 'SDLC models, requirements engineering, UML modelling, automated testing and DevOps CI/CD.' },
    { code: 'CCS 3206', name: 'Computer Organization and Assembly Language', description: 'x86/ARM assembly, registers, addressing modes, pipelining, interrupts and cache coherence.' },
    { code: 'CCS 3301', name: 'Database Management Systems', description: 'Relational normalization, indexing, query optimization, ACID transactions and recovery.' },
    { code: 'CCS 3304', name: 'Operating Systems', description: 'Process scheduling, synchronization, deadlocks, virtual memory and file systems.' },
    { code: 'CCS 3307', name: 'Computer Networks and Data Communication', description: 'OSI/TCP-IP protocol stack, subnetting, routing protocols and transport congestion control.' },
    { code: 'CSF 3302', name: 'Cryptography and Network Security', description: 'Symmetric/asymmetric primitives, AEAD, PKI, TLS 1.3 and key derivation protocols.' },
    { code: 'CSF 3305', name: 'Digital Forensics and Incident Response', description: 'Volatile memory acquisition, NTFS forensics, chain of custody and incident triage.' },
    { code: 'CDS 3301', name: 'Machine Learning and Statistical Modelling', description: 'Supervised/unsupervised learning, regularization, ensemble methods and model validation.' },
    { code: 'CIT 3203', name: 'Web Application Engineering', description: 'Modern full-stack web architecture, REST APIs, CORS and browser security hardening.' },
    { code: 'CCT 3204', name: 'Microprocessor Systems and Embedded Design', description: 'ARM/AVR microcontrollers, interrupts, DMA, SPI/I2C buses and RTOS scheduling.' },
    { code: 'CCS 3401', name: 'Distributed Systems and Cloud Computing', description: 'Consensus protocols (Raft/Paxos), replication, fault tolerance, containers and microservices.' },
    { code: 'CCS 3402', name: 'Artificial Intelligence and Knowledge Systems', description: 'Heuristic search, constraint satisfaction, probabilistic reasoning and neural architectures.' },
    { code: 'CCS 3403', name: 'Information Systems Audit and Governance', description: 'COBIT/ISO 27001 controls, IT risk management, compliance auditing and business continuity.' },
    { code: 'CCS 3404', name: 'Human-Computer Interaction and Usability', description: 'Cognitive ergonomics, interaction design, accessibility standards and empirical usability evaluation.' },

    // SEA Units
    { code: 'EEE 3201', name: 'Circuit Theory and Network Analysis', description: 'Thévenin/Norton equivalents, AC phasor resonance, transient RC/RLC response and network theorems.' },
    { code: 'EEE 3302', name: 'Power Systems Engineering and Protection', description: 'High-voltage transmission, symmetrical components, fault analysis and transformer differential protection.' },
    { code: 'EME 3201', name: 'Engineering Thermodynamics and Heat Transfer', description: 'Laws of thermodynamics, Carnot/Rankine cycles, conduction, convection and heat exchangers.' },
    { code: 'EME 3304', name: 'Fluid Mechanics and Hydraulic Machines', description: 'Bernoulli flow, Darcy-Weisbach pipe losses, centrifugal pump cavitation and hydraulic turbines.' },
    { code: 'ECE 3202', name: 'Structural Analysis and Reinforced Concrete Design', description: 'Limit state design, reinforced concrete beams, shear links and indeterminate frame analysis.' },

    // SBE Units
    { code: 'BFC 3201', name: 'Financial Accounting and Reporting Standards', description: 'IFRS 15 revenue recognition, IAS 1 financial statements, IAS 2 inventory valuation and ratio analysis.' },
    { code: 'BFC 3302', name: 'Corporate Finance and Investment Analysis', description: 'NPV/IRR capital budgeting, WACC, CAPM asset pricing, capital structure and working capital.' },
    { code: 'BEC 3204', name: 'Intermediate Macroeconomics and Econometrics', description: 'IS-LM and Mundell-Fleming open-economy policy, OLS Gauss-Markov assumptions and 2SLS.' },

    // SPAS Units
    { code: 'SMA 3201', name: 'Linear Algebra and Vector Spaces', description: 'Eigenvalues, orthogonal diagonalization, Rank-Nullity theorem, Gram-Schmidt and SVD.' },
    { code: 'SMA 3302', name: 'Probability Theory and Stochastic Processes', description: 'Central Limit Theorem, Poisson processes, Markov chains and convergence modes.' },
    { code: 'SAS 3301', name: 'Actuarial Mathematics and Life Contingencies', description: 'Survival models, force of mortality, net level premiums, prospective reserves and Gompertz-Makeham laws.' },

    // SHS Units
    { code: 'HPH 3201', name: 'Epidemiology and Biostatistics', description: 'Cohort relative risk, Bradford Hill causality, diagnostic screening PPV and confounding control.' },
    { code: 'HPH 3303', name: 'Environmental and Occupational Health', description: 'NIOSH hierarchy of controls, water quality surveillance, TWA exposure limits and biomedical waste.' },
    { code: 'HNS 3202', name: 'Medical-Surgical Nursing and Pathophysiology', description: 'Acute DKA fluid/electrolyte management, cardiac tamponade, sepsis resuscitation and cardiopulmonary care.' },
  ];

  const unitsByCode = new Map<string, { id: string; code: string; name: string }>();
  for (const u of unitSpecs) {
    const unit = await safeUpsert(prisma.unit, {
      where: {
        institutionId_code: {
          institutionId: institution.id,
          code: u.code,
        },
      },
      update: { name: u.name, description: u.description },
      create: {
        id: deterministicUuid(`unit:${u.code}`),
        institutionId: institution.id,
        code: u.code,
        name: u.name,
        description: u.description,
      },
    });
    unitsByCode.set(u.code, { id: unit.id, code: unit.code, name: unit.name });
  }

  // 7. CoDs — STRICTLY ONE COD PER SCHOOL (Pre-approved ACTIVE accounts)
  const codSpecs = [
    {
      staffNumber: 'MUST-COD-001',
      fullName: 'Dr. Amos Chege Kirongo',
      email: 'amos.kirongo@must.ac.ke',
      phoneNumber: '+254722410101',
      schoolCode: 'SCI',
    },
    {
      staffNumber: 'MUST-COD-003',
      fullName: 'Eng. Dr. David Mwangi',
      email: 'david.mwangi@must.ac.ke',
      phoneNumber: '+254722410103',
      schoolCode: 'SEA',
    },
    {
      staffNumber: 'MUST-COD-004',
      fullName: 'Dr. Beatrice Kagendo',
      email: 'beatrice.kagendo@must.ac.ke',
      phoneNumber: '+254722410104',
      schoolCode: 'SBE',
    },
    {
      staffNumber: 'MUST-COD-005',
      fullName: 'Prof. Samson Kinyua',
      email: 'samson.kinyua@must.ac.ke',
      phoneNumber: '+254722410105',
      schoolCode: 'SPAS',
    },
    {
      staffNumber: 'MUST-COD-006',
      fullName: 'Dr. Mercy Nkirote',
      email: 'mercy.nkirote@must.ac.ke',
      phoneNumber: '+254722410106',
      schoolCode: 'SHS',
    },
  ];

  const codBySchoolId = new Map<string, { id: string; userId: string; fullName: string; staffNumber: string }>();
  const designatedCodUserIds: string[] = [];

  for (const c of codSpecs) {
    const school = schoolsByCode.get(c.schoolCode)!;
    const user = await safeUpsert(prisma.user, {
      where: { email: c.email },
      update: {
        fullName: c.fullName,
        phoneNumber: c.phoneNumber,
        passwordHash: demoPasswordHash,
        role: Role.COD,
        status: AccountStatus.ACTIVE,
        institutionId: institution.id,
        emailVerifiedAt: new Date(),
      },
      create: {
        id: deterministicUuid(`user:cod:${c.staffNumber}`),
        institutionId: institution.id,
        email: c.email,
        fullName: c.fullName,
        phoneNumber: c.phoneNumber,
        passwordHash: demoPasswordHash,
        role: Role.COD,
        status: AccountStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const codProfile = await safeUpsert(prisma.cODProfile, {
      where: { userId: user.id },
      update: { schoolId: school.id, staffNumber: c.staffNumber },
      create: {
        id: deterministicUuid(`cod-profile:${c.staffNumber}`),
        userId: user.id,
        schoolId: school.id,
        staffNumber: c.staffNumber,
      },
    });

    designatedCodUserIds.push(user.id);
    codBySchoolId.set(school.id, {
      id: codProfile.id,
      userId: user.id,
      fullName: c.fullName,
      staffNumber: c.staffNumber,
    });
  }

  // Remove any extra CODs in School of Computing and Informatics (e.g., MUST-COD-002 / Dr. Dorothy Bundi)
  // or any other/legacy school so each school strictly has one single COD.
  const extraCods = await prisma.cODProfile.findMany({
    where: {
      user: { institutionId: institution.id },
      userId: { notIn: designatedCodUserIds },
    },
    select: { id: true, userId: true, schoolId: true },
  });

  const defaultFallbackCod = codBySchoolId.values().next().value;

  for (const extra of extraCods) {
    const targetCod = codBySchoolId.get(extra.schoolId) ?? defaultFallbackCod;
    if (targetCod) {
      await prisma.programmeUnitLecturer.updateMany({
        where: { assignedByCodId: extra.id },
        data: { assignedByCodId: targetCod.id },
      });
    } else {
      await prisma.programmeUnitLecturer.deleteMany({
        where: { assignedByCodId: extra.id },
      });
    }
    await prisma.cODProfile.delete({ where: { id: extra.id } });
    await prisma.user.deleteMany({ where: { id: extra.userId, role: Role.COD } });
  }

  // 8. Real MUST Lecturers across ALL 5 schools (Pre-approved ACTIVE accounts)
  const lecturerSpecs = [
    // School of Computing and Informatics (SCI)
    { staffNumber: 'MUST-LEC-101', fullName: 'Dr. Stephen Mburu', email: 'stephen.mburu@must.ac.ke', phoneNumber: '+254723510101', schoolCode: 'SCI' },
    { staffNumber: 'MUST-LEC-102', fullName: 'Dr. Patrick Kinyua', email: 'patrick.kinyua@must.ac.ke', phoneNumber: '+254723510102', schoolCode: 'SCI' },
    { staffNumber: 'MUST-LEC-103', fullName: 'Dr. Jane Kuria', email: 'jane.kuria@must.ac.ke', phoneNumber: '+254723510103', schoolCode: 'SCI' },
    { staffNumber: 'MUST-LEC-104', fullName: 'Mr. Bernard Shibwabo', email: 'bernard.shibwabo@must.ac.ke', phoneNumber: '+254723510104', schoolCode: 'SCI' },
    { staffNumber: 'MUST-LEC-105', fullName: 'Ms. Mary Kinyua', email: 'mary.kinyua@must.ac.ke', phoneNumber: '+254723510105', schoolCode: 'SCI' },
    { staffNumber: 'MUST-LEC-106', fullName: 'Mr. Kelvin Mutuma', email: 'kelvin.mutuma@must.ac.ke', phoneNumber: '+254723510106', schoolCode: 'SCI' },
    { staffNumber: 'MUST-LEC-107', fullName: 'Mr. Geoffrey Gitonga', email: 'geoffrey.gitonga@must.ac.ke', phoneNumber: '+254723510107', schoolCode: 'SCI' },
    { staffNumber: 'MUST-LEC-108', fullName: 'Dr. Collins Oduor', email: 'collins.oduor@must.ac.ke', phoneNumber: '+254723510108', schoolCode: 'SCI' },
    { staffNumber: 'MUST-LEC-109', fullName: 'Ms. Faith Njeru', email: 'faith.njeru@must.ac.ke', phoneNumber: '+254723510109', schoolCode: 'SCI' },
    { staffNumber: 'MUST-LEC-110', fullName: 'Mr. Peter Mwenda', email: 'peter.mwenda@must.ac.ke', phoneNumber: '+254723510110', schoolCode: 'SCI' },

    // School of Engineering and Architecture (SEA)
    { staffNumber: 'MUST-LEC-201', fullName: 'Eng. Dr. Samuel Kariuki', email: 'samuel.kariuki@must.ac.ke', phoneNumber: '+254723520201', schoolCode: 'SEA' },
    { staffNumber: 'MUST-LEC-202', fullName: 'Eng. Grace Muthoni', email: 'grace.muthoni@must.ac.ke', phoneNumber: '+254723520202', schoolCode: 'SEA' },
    { staffNumber: 'MUST-LEC-203', fullName: 'Eng. Dr. Joseph Mutua', email: 'joseph.mutua@must.ac.ke', phoneNumber: '+254723520203', schoolCode: 'SEA' },
    { staffNumber: 'MUST-LEC-204', fullName: 'Eng. Dennis Kiprop', email: 'dennis.kiprop@must.ac.ke', phoneNumber: '+254723520204', schoolCode: 'SEA' },

    // School of Business and Economics (SBE)
    { staffNumber: 'MUST-LEC-301', fullName: 'Dr. Catherine Wambui', email: 'catherine.wambui@must.ac.ke', phoneNumber: '+254723530301', schoolCode: 'SBE' },
    { staffNumber: 'MUST-LEC-302', fullName: 'CPA Robert Njoroge', email: 'robert.njoroge@must.ac.ke', phoneNumber: '+254723530302', schoolCode: 'SBE' },
    { staffNumber: 'MUST-LEC-303', fullName: 'Mr. Timothy Omondi', email: 'timothy.omondi@must.ac.ke', phoneNumber: '+254723530303', schoolCode: 'SBE' },

    // School of Pure and Applied Sciences (SPAS)
    { staffNumber: 'MUST-LEC-401', fullName: 'Dr. Elizabeth Chepkoech', email: 'elizabeth.chepkoech@must.ac.ke', phoneNumber: '+254723540401', schoolCode: 'SPAS' },
    { staffNumber: 'MUST-LEC-402', fullName: 'Dr. Harrison Muriuki', email: 'harrison.muriuki@must.ac.ke', phoneNumber: '+254723540402', schoolCode: 'SPAS' },
    { staffNumber: 'MUST-LEC-403', fullName: 'Ms. Vivian Achieng', email: 'vivian.achieng@must.ac.ke', phoneNumber: '+254723540403', schoolCode: 'SPAS' },

    // School of Health Sciences (SHS)
    { staffNumber: 'MUST-LEC-501', fullName: 'Dr. Florence Makena', email: 'florence.makena@must.ac.ke', phoneNumber: '+254723550501', schoolCode: 'SHS' },
    { staffNumber: 'MUST-LEC-502', fullName: 'Mr. Nicholas Kiplagat', email: 'nicholas.kiplagat@must.ac.ke', phoneNumber: '+254723550502', schoolCode: 'SHS' },
  ];

  const lecturersByStaff = new Map<string, { id: string; userId: string; fullName: string; staffNumber: string; schoolId: string }>();
  for (const l of lecturerSpecs) {
    const school = schoolsByCode.get(l.schoolCode)!;
    const user = await safeUpsert(prisma.user, {
      where: { email: l.email },
      update: {
        fullName: l.fullName,
        phoneNumber: l.phoneNumber,
        passwordHash: demoPasswordHash,
        role: Role.LECTURER,
        status: AccountStatus.ACTIVE,
        institutionId: institution.id,
        emailVerifiedAt: new Date(),
      },
      create: {
        id: deterministicUuid(`user:lec:${l.staffNumber}`),
        institutionId: institution.id,
        email: l.email,
        fullName: l.fullName,
        phoneNumber: l.phoneNumber,
        passwordHash: demoPasswordHash,
        role: Role.LECTURER,
        status: AccountStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const lectProfile = await safeUpsert(prisma.lecturerProfile, {
      where: { userId: user.id },
      update: { staffNumber: l.staffNumber, schoolId: school.id },
      create: {
        id: deterministicUuid(`lec-profile:${l.staffNumber}`),
        userId: user.id,
        staffNumber: l.staffNumber,
        schoolId: school.id,
      },
    });
    lecturersByStaff.set(l.staffNumber, {
      id: lectProfile.id,
      userId: user.id,
      fullName: l.fullName,
      staffNumber: l.staffNumber,
      schoolId: school.id,
    });
  }

  // 9. Map Real Units to Respective Schools & Courses + Assign Lecturers + Populate Question Banks
  type PerformanceBand = 'EXCELLING' | 'AVERAGE' | 'FAILING' | 'UPCOMING_ONLY';

  interface OfferingSpec {
    key: string;
    programmeCode: string;
    unitCode: string;
    yearOfStudy: number;
    semesterId: string;
    lecturerStaff: string | null;
    band: PerformanceBand;
    highAlerts?: number;
  }

  const offeringSpecs: OfferingSpec[] = [
    // =====================================================================
    // SCHOOL OF COMPUTING AND INFORMATICS (SCI) — Years 1..4, Semesters 1 & 2
    // =====================================================================
    // 1. B.Sc. Computer Science (CT201)
    { key: 'CT201-CCS3101', programmeCode: 'CT201', unitCode: 'CCS 3101', yearOfStudy: 1, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-107', band: 'EXCELLING' },
    { key: 'CT201-CCS3102', programmeCode: 'CT201', unitCode: 'CCS 3102', yearOfStudy: 1, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-109', band: 'AVERAGE' },
    { key: 'CT201-CCS3103', programmeCode: 'CT201', unitCode: 'CCS 3103', yearOfStudy: 1, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-103', band: 'EXCELLING' },
    { key: 'CT201-CCS3104', programmeCode: 'CT201', unitCode: 'CCS 3104', yearOfStudy: 1, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-110', band: 'AVERAGE' },
    { key: 'CT201-CCS3201', programmeCode: 'CT201', unitCode: 'CCS 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-108', band: 'EXCELLING' },
    { key: 'CT201-CCS3202', programmeCode: 'CT201', unitCode: 'CCS 3202', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-103', band: 'EXCELLING' },
    { key: 'CT201-CCS3205', programmeCode: 'CT201', unitCode: 'CCS 3205', yearOfStudy: 2, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-104', band: 'EXCELLING' },
    { key: 'CT201-CCS3206', programmeCode: 'CT201', unitCode: 'CCS 3206', yearOfStudy: 2, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-106', band: 'AVERAGE' },
    { key: 'CT201-CCS3301', programmeCode: 'CT201', unitCode: 'CCS 3301', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-102', band: 'EXCELLING' },
    { key: 'CT201-CCS3304', programmeCode: 'CT201', unitCode: 'CCS 3304', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-106', band: 'FAILING', highAlerts: 2 },
    { key: 'CT201-CCS3307', programmeCode: 'CT201', unitCode: 'CCS 3307', yearOfStudy: 3, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-105', band: 'EXCELLING' },
    { key: 'CT201-CSF3302', programmeCode: 'CT201', unitCode: 'CSF 3302', yearOfStudy: 3, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-101', band: 'EXCELLING' },
    { key: 'CT201-CCS3401', programmeCode: 'CT201', unitCode: 'CCS 3401', yearOfStudy: 4, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-101', band: 'EXCELLING' },
    { key: 'CT201-CCS3402', programmeCode: 'CT201', unitCode: 'CCS 3402', yearOfStudy: 4, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-102', band: 'EXCELLING' },
    { key: 'CT201-CCS3403', programmeCode: 'CT201', unitCode: 'CCS 3403', yearOfStudy: 4, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-108', band: 'AVERAGE' },
    { key: 'CT201-CCS3404', programmeCode: 'CT201', unitCode: 'CCS 3404', yearOfStudy: 4, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-109', band: 'EXCELLING' },

    // 2. B.Sc. Computer Technology (CT202)
    { key: 'CT202-CCS3101', programmeCode: 'CT202', unitCode: 'CCS 3101', yearOfStudy: 1, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-105', band: 'EXCELLING' },
    { key: 'CT202-CCS3102', programmeCode: 'CT202', unitCode: 'CCS 3102', yearOfStudy: 1, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-107', band: 'AVERAGE' },
    { key: 'CT202-CCS3103', programmeCode: 'CT202', unitCode: 'CCS 3103', yearOfStudy: 1, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-109', band: 'EXCELLING' },
    { key: 'CT202-CCS3104', programmeCode: 'CT202', unitCode: 'CCS 3104', yearOfStudy: 1, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-110', band: 'AVERAGE' },
    { key: 'CT202-CCT3204', programmeCode: 'CT202', unitCode: 'CCT 3204', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-105', band: 'EXCELLING' },
    { key: 'CT202-CCS3201', programmeCode: 'CT202', unitCode: 'CCS 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-106', band: 'FAILING' },
    { key: 'CT202-CCS3206', programmeCode: 'CT202', unitCode: 'CCS 3206', yearOfStudy: 2, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-107', band: 'EXCELLING' },
    { key: 'CT202-CCS3304', programmeCode: 'CT202', unitCode: 'CCS 3304', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-104', band: 'AVERAGE' },
    { key: 'CT202-CCS3307', programmeCode: 'CT202', unitCode: 'CCS 3307', yearOfStudy: 3, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-101', band: 'EXCELLING' },
    { key: 'CT202-CCS3401', programmeCode: 'CT202', unitCode: 'CCS 3401', yearOfStudy: 4, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-103', band: 'EXCELLING' },
    { key: 'CT202-CCS3403', programmeCode: 'CT202', unitCode: 'CCS 3403', yearOfStudy: 4, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-108', band: 'AVERAGE' },

    // 3. B.Sc. Information Technology (CT203)
    { key: 'CT203-CCS3101', programmeCode: 'CT203', unitCode: 'CCS 3101', yearOfStudy: 1, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-104', band: 'EXCELLING' },
    { key: 'CT203-CCS3102', programmeCode: 'CT203', unitCode: 'CCS 3102', yearOfStudy: 1, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-109', band: 'AVERAGE' },
    { key: 'CT203-CCS3103', programmeCode: 'CT203', unitCode: 'CCS 3103', yearOfStudy: 1, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-103', band: 'EXCELLING' },
    { key: 'CT203-CCS3104', programmeCode: 'CT203', unitCode: 'CCS 3104', yearOfStudy: 1, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-110', band: 'AVERAGE' },
    { key: 'CT203-CCS3201', programmeCode: 'CT203', unitCode: 'CCS 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-104', band: 'AVERAGE' },
    { key: 'CT203-CIT3203', programmeCode: 'CT203', unitCode: 'CIT 3203', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-107', band: 'AVERAGE' },
    { key: 'CT203-CCS3205', programmeCode: 'CT203', unitCode: 'CCS 3205', yearOfStudy: 2, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-105', band: 'EXCELLING' },
    { key: 'CT203-CCS3301', programmeCode: 'CT203', unitCode: 'CCS 3301', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-104', band: 'AVERAGE' },
    { key: 'CT203-CCS3307', programmeCode: 'CT203', unitCode: 'CCS 3307', yearOfStudy: 3, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-110', band: 'FAILING', highAlerts: 2 },
    { key: 'CT203-CCS3403', programmeCode: 'CT203', unitCode: 'CCS 3403', yearOfStudy: 4, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-102', band: 'EXCELLING' },
    { key: 'CT203-CCS3404', programmeCode: 'CT203', unitCode: 'CCS 3404', yearOfStudy: 4, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-109', band: 'EXCELLING' },

    // 4. B.Sc. Data Science (CT204)
    { key: 'CT204-CCS3102', programmeCode: 'CT204', unitCode: 'CCS 3102', yearOfStudy: 1, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-102', band: 'EXCELLING' },
    { key: 'CT204-CCS3104', programmeCode: 'CT204', unitCode: 'CCS 3104', yearOfStudy: 1, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-108', band: 'EXCELLING' },
    { key: 'CT204-CCS3201', programmeCode: 'CT204', unitCode: 'CCS 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-108', band: 'EXCELLING' },
    { key: 'CT204-CCS3205', programmeCode: 'CT204', unitCode: 'CCS 3205', yearOfStudy: 2, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-103', band: 'AVERAGE' },
    { key: 'CT204-CDS3301', programmeCode: 'CT204', unitCode: 'CDS 3301', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-102', band: 'EXCELLING' },
    { key: 'CT204-CCS3301', programmeCode: 'CT204', unitCode: 'CCS 3301', yearOfStudy: 3, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-108', band: 'EXCELLING' },
    { key: 'CT204-CCS3402', programmeCode: 'CT204', unitCode: 'CCS 3402', yearOfStudy: 4, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-102', band: 'EXCELLING' },
    { key: 'CT204-CCS3401', programmeCode: 'CT204', unitCode: 'CCS 3401', yearOfStudy: 4, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-101', band: 'EXCELLING' },

    // 5. B.Sc. Computer Security and Forensics (CT206)
    { key: 'CT206-CCS3101', programmeCode: 'CT206', unitCode: 'CCS 3101', yearOfStudy: 1, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-101', band: 'EXCELLING' },
    { key: 'CT206-CCS3104', programmeCode: 'CT206', unitCode: 'CCS 3104', yearOfStudy: 1, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-109', band: 'AVERAGE' },
    { key: 'CT206-CCS3201', programmeCode: 'CT206', unitCode: 'CCS 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-106', band: 'AVERAGE' },
    { key: 'CT206-CCS3206', programmeCode: 'CT206', unitCode: 'CCS 3206', yearOfStudy: 2, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-105', band: 'EXCELLING' },
    { key: 'CT206-CSF3302', programmeCode: 'CT206', unitCode: 'CSF 3302', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-101', band: 'EXCELLING' },
    { key: 'CT206-CSF3305', programmeCode: 'CT206', unitCode: 'CSF 3305', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-109', band: 'AVERAGE' },
    { key: 'CT206-CCS3304', programmeCode: 'CT206', unitCode: 'CCS 3304', yearOfStudy: 3, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-103', band: 'EXCELLING' },
    { key: 'CT206-CCS3307', programmeCode: 'CT206', unitCode: 'CCS 3307', yearOfStudy: 3, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-107', band: 'AVERAGE' },
    { key: 'CT206-CCS3401', programmeCode: 'CT206', unitCode: 'CCS 3401', yearOfStudy: 4, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-101', band: 'EXCELLING' },
    { key: 'CT206-CCS3403', programmeCode: 'CT206', unitCode: 'CCS 3403', yearOfStudy: 4, semesterId: semester2.id, lecturerStaff: 'MUST-LEC-110', band: 'EXCELLING' },

    // =====================================================================
    // SCHOOL OF ENGINEERING AND ARCHITECTURE (SEA)
    // =====================================================================
    // B.Tech. Electrical and Electronic Engineering (EG201)
    { key: 'EG209-EEE3201', programmeCode: 'EG209', unitCode: 'EEE 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-201', band: 'EXCELLING' },
    { key: 'EG209-EME3201', programmeCode: 'EG209', unitCode: 'EME 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-204', band: 'FAILING', highAlerts: 1 },
    { key: 'EG209-EEE3302', programmeCode: 'EG209', unitCode: 'EEE 3302', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-202', band: 'EXCELLING' },

    // B.Tech. Mechanical Engineering (EG202)
    { key: 'EG202-EME3201', programmeCode: 'EG202', unitCode: 'EME 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-203', band: 'EXCELLING' },
    { key: 'EG202-EME3304', programmeCode: 'EG202', unitCode: 'EME 3304', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-203', band: 'AVERAGE' },

    // B.Tech. Civil Engineering (EG203)
    { key: 'EG201-ECE3202', programmeCode: 'EG201', unitCode: 'ECE 3202', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-201', band: 'EXCELLING' },

    // =====================================================================
    // SCHOOL OF BUSINESS AND ECONOMICS (SBE)
    // =====================================================================
    // Bachelor of Commerce (BE201)
    { key: 'BS203-BFC3201', programmeCode: 'BS203', unitCode: 'BFC 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-302', band: 'EXCELLING' },
    { key: 'BS203-BFC3302', programmeCode: 'BS203', unitCode: 'BFC 3302', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-301', band: 'EXCELLING' },

    // B.Sc. Economics (BE202)
    { key: 'BS207-BEC3204', programmeCode: 'BS207', unitCode: 'BEC 3204', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-301', band: 'AVERAGE' },
    { key: 'BS207-BFC3302', programmeCode: 'BS207', unitCode: 'BFC 3302', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-303', band: 'FAILING', highAlerts: 1 },

    // =====================================================================
    // SCHOOL OF PURE AND APPLIED SCIENCES (SPAS)
    // =====================================================================
    // B.Sc. Actuarial Science (AS201)
    { key: 'SC204-SMA3201', programmeCode: 'SC204', unitCode: 'SMA 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-401', band: 'EXCELLING' },
    { key: 'SC204-SAS3301', programmeCode: 'SC204', unitCode: 'SAS 3301', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-402', band: 'EXCELLING' },

    // B.Sc. Mathematics and Computer Science (AS202)
    { key: 'SC205-SMA3201', programmeCode: 'SC205', unitCode: 'SMA 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-403', band: 'FAILING' },
    { key: 'SC205-SMA3302', programmeCode: 'SC205', unitCode: 'SMA 3302', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-401', band: 'AVERAGE' },

    // =====================================================================
    // SCHOOL OF HEALTH SCIENCES (SHS)
    // =====================================================================
    // B.Sc. Public Health (HS201)
    { key: 'HS201-HPH3201', programmeCode: 'HS201', unitCode: 'HPH 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-501', band: 'EXCELLING' },
    { key: 'HS201-HPH3303', programmeCode: 'HS201', unitCode: 'HPH 3303', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-501', band: 'EXCELLING' },

    // B.Sc. Nursing (HS202)
    { key: 'NS201-HPH3201', programmeCode: 'NS201', unitCode: 'HPH 3201', yearOfStudy: 2, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-502', band: 'AVERAGE' },
    { key: 'NS201-HNS3202', programmeCode: 'NS201', unitCode: 'HNS 3202', yearOfStudy: 3, semesterId: semester1.id, lecturerStaff: 'MUST-LEC-502', band: 'EXCELLING' },
  ];

  const programmeUnitsByKey = new Map<
    string,
    { id: string; programmeId: string; unitId: string; unitCode: string; yearOfStudy: number; spec: OfferingSpec }
  >();

  console.log(`[seed] Seeding ${offeringSpecs.length} programme unit offerings & lecturer assignments...`);
  for (let i = 0; i < offeringSpecs.length; i += 10) {
    await Promise.all(offeringSpecs.slice(i, i + 10).map(async (spec) => {
    const prog = programmesByCode.get(spec.programmeCode)!;
    const unit = unitsByCode.get(spec.unitCode)!;
    const schoolCod = codBySchoolId.get(prog.schoolId)!;

    const pu = await safeUpsert(prisma.programmeUnit, {
      where: {
        programmeId_unitId_yearOfStudy: {
          programmeId: prog.id,
          unitId: unit.id,
          yearOfStudy: spec.yearOfStudy,
        },
      },
      update: {
        semesterId: spec.semesterId,
        isCompulsory: true,
      },
      create: {
        id: deterministicUuid(`pu:${spec.key}`),
        programmeId: prog.id,
        unitId: unit.id,
        semesterId: spec.semesterId,
        yearOfStudy: spec.yearOfStudy,
        isCompulsory: true,
      },
    });

    programmeUnitsByKey.set(spec.key, {
      id: pu.id,
      programmeId: prog.id,
      unitId: unit.id,
      unitCode: unit.code,
      yearOfStudy: spec.yearOfStudy,
      spec,
    });

    if (spec.lecturerStaff) {
      const lecturer = lecturersByStaff.get(spec.lecturerStaff)!;
      await safeUpsert(prisma.programmeUnitLecturer, {
        where: { programmeUnitId: pu.id },
        update: {
          lecturerId: lecturer.id,
          assignedByCodId: schoolCod.id,
        },
        create: {
          id: deterministicUuid(`pul:${spec.key}`),
          programmeUnitId: pu.id,
          lecturerId: lecturer.id,
          assignedByCodId: schoolCod.id,
        },
      });

      // Populate Lecturer's Question Bank for this ProgrammeUnit
      const templates = UNIT_QUESTION_BANKS[spec.unitCode] ?? [];
      for (let idx = 0; idx < templates.length; idx += 1) {
        const tpl = templates[idx];
        const qBankId = deterministicUuid(`qbank:${spec.key}:${lecturer.staffNumber}:${idx}`);

        await prisma.questionBankOption.deleteMany({ where: { itemId: qBankId } });
        await prisma.questionBankItem.upsert({
          where: { id: qBankId },
          update: {
            lecturerId: lecturer.id,
            programmeUnitId: pu.id,
            statement: tpl.statement,
            type: tpl.type,
            marks: tpl.marks,
            options: {
              create: tpl.options.map((opt, optIdx) => ({
                id: deterministicUuid(`qbank-opt:${qBankId}:${optIdx}`),
                text: opt.text,
                isCorrect: opt.isCorrect,
                position: optIdx + 1,
              })),
            },
          },
          create: {
            id: qBankId,
            lecturerId: lecturer.id,
            programmeUnitId: pu.id,
            statement: tpl.statement,
            type: tpl.type,
            marks: tpl.marks,
            options: {
              create: tpl.options.map((opt, optIdx) => ({
                id: deterministicUuid(`qbank-opt:${qBankId}:${optIdx}`),
                text: opt.text,
                isCorrect: opt.isCorrect,
                position: optIdx + 1,
              })),
            },
          },
        });
      }
    }
    }));
  }

  // 10. Real MUST Students across ALL 5 schools & 14 courses (ACTIVE + CONFIRMED units)
  interface StudentSpec {
    regNo: string;
    fullName: string;
    email: string;
    phone: string;
    programmeCode: string;
    yearOfStudy: number;
    semester?: number;
    leadershipRole: StudentLeadershipRole | null;
  }

  const sciCohortGenerator = (): StudentSpec[] => {
    const programmes = [
      { code: 'CT201', prefix: 108, phonePrefix: '201' },
      { code: 'CT202', prefix: 109, phonePrefix: '202' },
      { code: 'CT203', prefix: 110, phonePrefix: '203' },
      { code: 'CT204', prefix: 111, phonePrefix: '204' },
      { code: 'CT206', prefix: 112, phonePrefix: '206' },
    ];
    const givenNames = [
      'Brian', 'Faith', 'Dennis', 'Mercy', 'Kevin', 'Esther',
      'Victor', 'Grace', 'Collins', 'Sharon', 'Ian', 'Lydia',
      'Samuel', 'Beatrice', 'Daniel', 'Cynthia', 'Patrick', 'Irene',
      'George', 'Purity', 'Alex', 'Joan', 'Eric', 'Naomi',
      'Emmanuel', 'Brenda', 'Kelvin', 'Abigael', 'Martin', 'Doreen',
      'Victorine', 'Caroline', 'Moses', 'Gloria', 'Hellen', 'David',
      'Lilian', 'Josephine', 'Evans', 'Winnie', 'Allan', 'Millicent',
      'Stephen', 'Joyce', 'Nancy', 'Rosemary', 'Francis', 'Agnes',
      'Edwin', 'Annastacia', 'Priscilla', 'Anthony', 'Evelyn', 'Ruth',
      'Pauline', 'Kenneth', 'Stella', 'Lawrence', 'Diana', 'Simon',
    ];
    const familyNames = [
      'Mungai', 'Mwangi', 'Nzioka', 'Korir', 'Ochieng', 'Kamau',
      'Kosgei', 'Kathure', 'Bett', 'Odhiambo', 'Githae', 'Onsongo',
      'Njeru', 'Gitonga', 'Kobia', 'Maina', 'Wekesa', 'Mutembei',
      'Onyango', 'Muriuki', 'Ndungu', 'Ruto', 'Musyoka', 'Kariuki',
      'Tanui', 'Owino', 'Kaaria', 'Langat', 'Wachira', 'Mugambi',
      'Ombati', 'Sang', 'Ngugi', 'Wafula', 'Kirimi', 'Thuo',
      'Macharia', 'Okoth', 'Murithi', 'Kinyanjui', 'Cheruiyot', 'Otieno',
      'Kyalo', 'Ouma', 'Kilonzo', 'Rotich', 'Ngeno', 'Muli',
      'Githinji', 'Yegon', 'Ndambuki', 'Waweru', 'Bii', 'Simiyu',
      'Bundi', 'Njuguna', 'Oloo', 'Koech', 'Mbugua', 'Towett',
    ];
    const intakeByYear: Record<number, string> = { 1: '26', 2: '25', 3: '23', 4: '22' };
    const generated: StudentSpec[] = [];

    programmes.forEach((prog, pIdx) => {
      for (let year = 1; year <= 4; year += 1) {
        // 6 students per year (one single class per programme year, currently in Semester 1)
        // Strictly 1 CLASS_REP and 1 CLASS_REP_ASSISTANT per programme per year
        for (let slot = 1; slot <= 6; slot += 1) {
          const semester = 1;
          const leadershipRole: StudentLeadershipRole | null =
            slot === 1
              ? StudentLeadershipRole.CLASS_REP
              : slot === 2
                ? StudentLeadershipRole.CLASS_REP_ASSISTANT
                : null;
          const seq = year * 100 + slot;
          const regNo = `${prog.code}/${prog.prefix}${String(seq).padStart(3, '0')}/${intakeByYear[year]}`;
          const nameSeed = pIdx * 29 + year * 7 + slot;
          const first = givenNames[nameSeed % givenNames.length];
          const middle = givenNames[(nameSeed * 3 + 5) % givenNames.length];
          const last = familyNames[(nameSeed * 5 + 11) % familyNames.length];
          const fullName = `${first} ${middle} ${last}`;
          const email = `${first.toLowerCase()}.${last.toLowerCase()}.${prog.code.toLowerCase()}y${year}s${slot}@students.must.ac.ke`;
          const phone = `+2547${prog.phonePrefix}${year}${String(slot).padStart(4, '0')}`;

          generated.push({
            regNo,
            fullName,
            email,
            phone,
            programmeCode: prog.code,
            yearOfStudy: year,
            semester,
            leadershipRole,
          });
        }
      }
    });

    return generated;
  };

  const studentSpecs: StudentSpec[] = [
    ...sciCohortGenerator(),

    // =====================================================================
    // SCHOOL OF ENGINEERING AND ARCHITECTURE (SEA — 16 students)
    // =====================================================================
    // EG201 Year 2 (4 students)
    { regNo: 'EG209/115101/24', fullName: 'Allan Kibet Cheruiyot', email: 'allan.cheruiyot@students.must.ac.ke', phone: '+254711301001', programmeCode: 'EG209', yearOfStudy: 2, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'EG209/115102/24', fullName: 'Millicent Wanjiru Kamau', email: 'millicent.kamau@students.must.ac.ke', phone: '+254711301002', programmeCode: 'EG209', yearOfStudy: 2, leadershipRole: null },
    { regNo: 'EG209/115103/24', fullName: 'Stephen Musyoka Kyalo', email: 'stephen.kyalo@students.must.ac.ke', phone: '+254711301003', programmeCode: 'EG209', yearOfStudy: 2, leadershipRole: null },
    { regNo: 'EG209/115104/24', fullName: 'Joyce Atieno Ouma', email: 'joyce.ouma@students.must.ac.ke', phone: '+254711301004', programmeCode: 'EG209', yearOfStudy: 2, leadershipRole: null },

    // EG201 Year 3 (4 students)
    { regNo: 'EG209/105201/23', fullName: 'Kelvin Mutua Kilonzo', email: 'kelvin.kilonzo@students.must.ac.ke', phone: '+254711301101', programmeCode: 'EG209', yearOfStudy: 3, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'EG209/105202/23', fullName: 'Nancy Chemutai Rotich', email: 'nancy.rotich@students.must.ac.ke', phone: '+254711301102', programmeCode: 'EG209', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'EG209/105203/23', fullName: 'Brian Kimutai Ngeno', email: 'brian.ngeno@students.must.ac.ke', phone: '+254711301103', programmeCode: 'EG209', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'EG209/105204/23', fullName: 'Rosemary Mwende Muli', email: 'rosemary.muli@students.must.ac.ke', phone: '+254711301104', programmeCode: 'EG209', yearOfStudy: 3, leadershipRole: null },

    // EG202 Year 2 & Year 3 (4 students)
    { regNo: 'EG202/115301/24', fullName: 'Francis Ochieng Otieno', email: 'francis.otieno@students.must.ac.ke', phone: '+254711302001', programmeCode: 'EG202', yearOfStudy: 2, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'EG202/115302/24', fullName: 'Agnes Nyakio Githinji', email: 'agnes.githinji@students.must.ac.ke', phone: '+254711302002', programmeCode: 'EG202', yearOfStudy: 2, leadershipRole: null },
    { regNo: 'EG202/105301/23', fullName: 'Edwin Kiprotich Yegon', email: 'edwin.yegon@students.must.ac.ke', phone: '+254711302101', programmeCode: 'EG202', yearOfStudy: 3, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'EG202/105302/23', fullName: 'Annastacia Kanini Ndambuki', email: 'annastacia.ndambuki@students.must.ac.ke', phone: '+254711302102', programmeCode: 'EG202', yearOfStudy: 3, leadershipRole: null },

    // EG203 Year 3 (4 students)
    { regNo: 'EG201/105401/23', fullName: 'Martin Mwangi Waweru', email: 'martin.waweru@students.must.ac.ke', phone: '+254711303001', programmeCode: 'EG201', yearOfStudy: 3, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'EG201/105402/23', fullName: 'Priscilla Cherono Bii', email: 'priscilla.bii@students.must.ac.ke', phone: '+254711303002', programmeCode: 'EG201', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'EG201/105403/23', fullName: 'Anthony Wekesa Simiyu', email: 'anthony.simiyu@students.must.ac.ke', phone: '+254711303003', programmeCode: 'EG201', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'EG201/105404/23', fullName: 'Evelyn Mukiri Bundi', email: 'evelyn.bundi@students.must.ac.ke', phone: '+254711303004', programmeCode: 'EG201', yearOfStudy: 3, leadershipRole: null },

    // =====================================================================
    // SCHOOL OF BUSINESS AND ECONOMICS (SBE — 10 students)
    // =====================================================================
    // BE201 Year 2 (3 students)
    { regNo: 'BS203/116101/24', fullName: 'Caroline Wanjiku Njuguna', email: 'caroline.njuguna@students.must.ac.ke', phone: '+254711401001', programmeCode: 'BS203', yearOfStudy: 2, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'BS203/116102/24', fullName: 'Victor Odhiambo Oloo', email: 'victor.oloo@students.must.ac.ke', phone: '+254711401002', programmeCode: 'BS203', yearOfStudy: 2, leadershipRole: null },
    { regNo: 'BS203/116103/24', fullName: 'Ruth Jepchumba Koech', email: 'ruth.koech@students.must.ac.ke', phone: '+254711401003', programmeCode: 'BS203', yearOfStudy: 2, leadershipRole: null },

    // BE201 Year 3 (3 students)
    { regNo: 'BS203/106101/23', fullName: 'Pauline Njeri Mbugua', email: 'pauline.mbugua@students.must.ac.ke', phone: '+254711401101', programmeCode: 'BS203', yearOfStudy: 3, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'BS203/106102/23', fullName: 'Kenneth Kiptoo Sang', email: 'kenneth.sang@students.must.ac.ke', phone: '+254711401102', programmeCode: 'BS203', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'BS203/106103/23', fullName: 'Stella Kathure Kobia', email: 'stella.kobia@students.must.ac.ke', phone: '+254711401103', programmeCode: 'BS203', yearOfStudy: 3, leadershipRole: null },

    // BE202 Year 3 (4 students)
    { regNo: 'BS207/106201/23', fullName: 'Lawrence Omondi Onyango', email: 'lawrence.onyango@students.must.ac.ke', phone: '+254711402001', programmeCode: 'BS207', yearOfStudy: 3, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'BS207/106202/23', fullName: 'Diana Chepkirui Towett', email: 'diana.towett@students.must.ac.ke', phone: '+254711402002', programmeCode: 'BS207', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'BS207/106203/23', fullName: 'Simon Muriuki Irungu', email: 'simon.irungu@students.must.ac.ke', phone: '+254711402003', programmeCode: 'BS207', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'BS207/106204/23', fullName: 'Jackline Moraa Nyambane', email: 'jackline.nyambane@students.must.ac.ke', phone: '+254711402004', programmeCode: 'BS207', yearOfStudy: 3, leadershipRole: null },

    // =====================================================================
    // SCHOOL OF PURE AND APPLIED SCIENCES (SPAS — 10 students)
    // =====================================================================
    // AS201 Year 2 & Year 3 (5 students)
    { regNo: 'SC204/117101/24', fullName: 'Brenda Chebet Kipkemoi', email: 'brenda.kipkemoi@students.must.ac.ke', phone: '+254711501001', programmeCode: 'SC204', yearOfStudy: 2, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'SC204/117102/24', fullName: 'Michael Njoroge Gitau', email: 'michael.gitau@students.must.ac.ke', phone: '+254711501002', programmeCode: 'SC204', yearOfStudy: 2, leadershipRole: null },
    { regNo: 'SC204/107101/23', fullName: 'Grace Wambui Macharia', email: 'grace.macharia@students.must.ac.ke', phone: '+254711501101', programmeCode: 'SC204', yearOfStudy: 3, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'SC204/107102/23', fullName: 'Felix Kiprono Rono', email: 'felix.rono@students.must.ac.ke', phone: '+254711501102', programmeCode: 'SC204', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'SC204/107103/23', fullName: 'Teresia Ndunge Mutiso', email: 'teresia.mutiso@students.must.ac.ke', phone: '+254711501103', programmeCode: 'SC204', yearOfStudy: 3, leadershipRole: null },

    // AS202 Year 2 & Year 3 (5 students)
    { regNo: 'SC205/117201/24', fullName: 'Johnstone Wafula Nekesa', email: 'johnstone.nekesa@students.must.ac.ke', phone: '+254711502001', programmeCode: 'SC205', yearOfStudy: 2, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'SC205/117202/24', fullName: 'Sandra Akoth Opiyo', email: 'sandra.opiyo@students.must.ac.ke', phone: '+254711502002', programmeCode: 'SC205', yearOfStudy: 2, leadershipRole: null },
    { regNo: 'SC205/107201/23', fullName: 'Benson Kinyua Mutembei', email: 'benson.mutembei@students.must.ac.ke', phone: '+254711502101', programmeCode: 'SC205', yearOfStudy: 3, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'SC205/107202/23', fullName: 'Winfred Nyokabi Kimani', email: 'winfred.kimani@students.must.ac.ke', phone: '+254711502102', programmeCode: 'SC205', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'SC205/107203/23', fullName: 'Ezekiel Kiplimo Tanui', email: 'ezekiel.tanui@students.must.ac.ke', phone: '+254711502103', programmeCode: 'SC205', yearOfStudy: 3, leadershipRole: null },

    // =====================================================================
    // SCHOOL OF HEALTH SCIENCES (SHS — 10 students)
    // =====================================================================
    // HS201 Year 2 & Year 3 (5 students)
    { regNo: 'HS201/118101/24', fullName: 'Lilian Wanjiru Karimi', email: 'lilian.karimi@students.must.ac.ke', phone: '+254711601001', programmeCode: 'HS201', yearOfStudy: 2, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'HS201/118102/24', fullName: 'Daniel Kipchirchir Bett', email: 'daniel.bett@students.must.ac.ke', phone: '+254711601002', programmeCode: 'HS201', yearOfStudy: 2, leadershipRole: null },
    { regNo: 'HS201/108101/23', fullName: 'Beatrice Adhiambo Odhiambo', email: 'beatrice.odhiambo@students.must.ac.ke', phone: '+254711601101', programmeCode: 'HS201', yearOfStudy: 3, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'HS201/108102/23', fullName: 'Peter Mwenda Gitonga', email: 'peter.gitonga@students.must.ac.ke', phone: '+254711601102', programmeCode: 'HS201', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'HS201/108103/23', fullName: 'Salome Chepkoech Korir', email: 'salome.korir@students.must.ac.ke', phone: '+254711601103', programmeCode: 'HS201', yearOfStudy: 3, leadershipRole: null },

    // HS202 Year 2 & Year 3 (5 students)
    { regNo: 'NS201/118201/24', fullName: 'Miriam Nkirote Mugambi', email: 'miriam.mugambi@students.must.ac.ke', phone: '+254711602001', programmeCode: 'NS201', yearOfStudy: 2, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'NS201/118202/24', fullName: 'David Kiplangat Koech', email: 'david.koech@students.must.ac.ke', phone: '+254711602002', programmeCode: 'NS201', yearOfStudy: 2, leadershipRole: null },
    { regNo: 'NS201/108201/23', fullName: 'Zipporah Nyambura Mwangi', email: 'zipporah.mwangi@students.must.ac.ke', phone: '+254711602101', programmeCode: 'NS201', yearOfStudy: 3, leadershipRole: StudentLeadershipRole.CLASS_REP },
    { regNo: 'NS201/108202/23', fullName: 'Caleb Omondi Owino', email: 'caleb.owino@students.must.ac.ke', phone: '+254711602102', programmeCode: 'NS201', yearOfStudy: 3, leadershipRole: null },
    { regNo: 'NS201/108203/23', fullName: 'Rebecca Jepkorir Chelimo', email: 'rebecca.chelimo@students.must.ac.ke', phone: '+254711602103', programmeCode: 'NS201', yearOfStudy: 3, leadershipRole: null },
  ];

  const validSeedStudentIds = new Set(
    studentSpecs.map((s) => deterministicUuid(`user:stu:${s.regNo}`)),
  );
  const existingSeedStudentUsers = await prisma.user.findMany({
    where: {
      institutionId: institution.id,
      role: Role.STUDENT,
      email: { endsWith: '@students.must.ac.ke' },
    },
    select: { id: true, email: true },
  });
  // Only clean up legacy deterministic seed records, never manually registered students
  const staleSeedStudentIds = existingSeedStudentUsers
    .filter((u) => !validSeedStudentIds.has(u.id) && /\.[a-z]+\.[a-z0-9]+y[1-4]s[1-6]@students\.must\.ac\.ke$/i.test(u.email))
    .map((u) => u.id);
  if (staleSeedStudentIds.length > 0) {
    await prisma.examAttempt.deleteMany({
      where: { student: { userId: { in: staleSeedStudentIds } } },
    });
    await prisma.studentUnitEnrollment.deleteMany({
      where: { student: { userId: { in: staleSeedStudentIds } } },
    });
    await prisma.user.deleteMany({ where: { id: { in: staleSeedStudentIds } } });
  }

  // Clear all existing leadership roles in the database before reassigning cohorts
  await prisma.$executeRawUnsafe(
    'UPDATE "StudentProfile" SET "leadershipRole" = NULL WHERE "leadershipRole" IS NOT NULL',
  );

  // Deduplicate leadership roles using the exact DB unique index tuple:
  // (schoolId, programmeId, academicYear=2026, semester, yearOfStudy, leadershipRole)
  const assignedCohortLeaders = new Set<string>();
  for (const s of studentSpecs) {
    if (!s.leadershipRole) continue;
    const prog = programmesByCode.get(s.programmeCode);
    if (!prog) {
      s.leadershipRole = null;
      continue;
    }
    const sem = s.semester ?? 1;
    const leaderKey = `${prog.schoolId}:${prog.id}:2026:S${sem}:Y${s.yearOfStudy}:${s.leadershipRole}`;
    if (assignedCohortLeaders.has(leaderKey)) {
      s.leadershipRole = null;
    } else {
      assignedCohortLeaders.add(leaderKey);
    }
  }

  const studentsByCohort = new Map<
    string,
    Array<{ id: string; userId: string; regNo: string; fullName: string }>
  >();

  console.log(`[seed] Seeding ${studentSpecs.length} students & confirmed unit enrollments...`);
  for (let i = 0; i < studentSpecs.length; i += 10) {
    await Promise.all(studentSpecs.slice(i, i + 10).map(async (s) => {
    const prog = programmesByCode.get(s.programmeCode)!;
    const user = await safeUpsert(prisma.user, {
      where: { email: s.email },
      update: {
        fullName: s.fullName,
        phoneNumber: s.phone,
        passwordHash: demoPasswordHash,
        role: Role.STUDENT,
        status: AccountStatus.ACTIVE,
        institutionId: institution.id,
        emailVerifiedAt: new Date(),
      },
      create: {
        id: deterministicUuid(`user:stu:${s.regNo}`),
        institutionId: institution.id,
        email: s.email,
        fullName: s.fullName,
        phoneNumber: s.phone,
        passwordHash: demoPasswordHash,
        role: Role.STUDENT,
        status: AccountStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const studentSemester = s.semester ?? 1;
    const expectedSemesterId = studentSemester === 2 ? semester2.id : semester1.id;

    const studentProfile = await safeUpsert(prisma.studentProfile, {
      where: { userId: user.id },
      update: {
        registrationNumber: s.regNo,
        schoolId: prog.schoolId,
        programmeId: prog.id,
        yearOfStudy: s.yearOfStudy,
        academicYear: 2026,
        semester: studentSemester,
        leadershipRole: s.leadershipRole,
        unitConfirmationCompletedAt: new Date(),
      },
      create: {
        id: deterministicUuid(`stu-profile:${s.regNo}`),
        userId: user.id,
        registrationNumber: s.regNo,
        schoolId: prog.schoolId,
        programmeId: prog.id,
        yearOfStudy: s.yearOfStudy,
        academicYear: 2026,
        semester: studentSemester,
        leadershipRole: s.leadershipRole,
        unitConfirmationCompletedAt: new Date(),
      },
    });

    const cohortKey = `${s.programmeCode}:Y${s.yearOfStudy}:S${studentSemester}`;
    const cohortList = studentsByCohort.get(cohortKey) ?? [];
    cohortList.push({
      id: studentProfile.id,
      userId: user.id,
      regNo: s.regNo,
      fullName: s.fullName,
    });
    studentsByCohort.set(cohortKey, cohortList);

    // Auto-confirm unit enrollments for all matching ProgrammeUnits (Programme + Year + Semester)
    for (const pu of programmeUnitsByKey.values()) {
      if (
        pu.programmeId === prog.id &&
        pu.yearOfStudy === s.yearOfStudy &&
        pu.spec.semesterId === expectedSemesterId
      ) {
        await safeUpsert(prisma.studentUnitEnrollment, {
          where: {
            studentId_programmeUnitId: {
              studentId: studentProfile.id,
              programmeUnitId: pu.id,
            },
          },
          update: {
            status: EnrollmentStatus.CONFIRMED,
            confirmedAt: new Date(),
          },
          create: {
            id: deterministicUuid(`enroll:${s.regNo}:${pu.id}`),
            studentId: studentProfile.id,
            programmeUnitId: pu.id,
            status: EnrollmentStatus.CONFIRMED,
            confirmedAt: new Date(),
          },
        });
      }
    }
    }));
  }

  // 11. Completed & Graded Examinations across ALL 5 schools
  const scoreProfiles: Record<PerformanceBand, number[]> = {
    EXCELLING: [35, 32, 30, 28, 25, 22, 19, 14],
    AVERAGE: [27, 23, 20, 18, 15, 13],
    FAILING: [22, 17, 14, 12, 10, 8],
    UPCOMING_ONLY: [],
  };

  let completedExamsSeeded = 0;
  let gradedAttemptsSeeded = 0;

  console.log('[seed] Seeding completed & graded examinations...');
  for (const [key, pu] of programmeUnitsByKey.entries()) {
    if (!pu.spec.lecturerStaff || pu.spec.band === 'UPCOMING_ONLY') continue;
    if (completedExamsSeeded % 10 === 0) {
      console.log(`[seed]   processed ${completedExamsSeeded} exams so far...`);
    }
    const lecturer = lecturersByStaff.get(pu.spec.lecturerStaff)!;
    const templates = UNIT_QUESTION_BANKS[pu.unitCode] ?? [];
    if (!templates.length) continue;

    const puSemNum = pu.spec.semesterId === semester2.id ? 2 : 1;
    const cohortKey = `${pu.spec.programmeCode}:Y${pu.yearOfStudy}:S${puSemNum}`;
    const cohortStudents = studentsByCohort.get(cohortKey) ?? [];
    if (!cohortStudents.length) continue;

    const examId = deterministicUuid(`exam:completed:${key}`);
    const examStartsAt = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const examEndsAt = new Date(examStartsAt.getTime() + 120 * 60 * 1000);

    await prisma.examAttempt.deleteMany({ where: { examId } });
    await prisma.examQuestion.deleteMany({ where: { examId } });
    await prisma.examProgramme.deleteMany({ where: { examId } });
    await prisma.invigilatorAssignment.deleteMany({ where: { examId } });

    const exam = await prisma.exam.upsert({
      where: { id: examId },
      update: {
        institutionId: institution.id,
        unitId: pu.unitId,
        programmeUnitId: pu.id,
        createdById: lecturer.userId,
        title: `${pu.unitCode} — Main CAT & Theory Assessment (${pu.spec.programmeCode})`,
        instructions: 'Answer all objective and structured written questions. ExamGuard proctoring active.',
        durationMinutes: 90,
        startsAt: examStartsAt,
        endsAt: examEndsAt,
        status: ExamStatus.COMPLETED,
        releasedAt: new Date(examStartsAt.getTime() - 60 * 60 * 1000),
      },
      create: {
        id: examId,
        institutionId: institution.id,
        unitId: pu.unitId,
        programmeUnitId: pu.id,
        createdById: lecturer.userId,
        title: `${pu.unitCode} — Main CAT & Theory Assessment (${pu.spec.programmeCode})`,
        instructions: 'Answer all objective and structured written questions. ExamGuard proctoring active.',
        durationMinutes: 90,
        startsAt: examStartsAt,
        endsAt: examEndsAt,
        status: ExamStatus.COMPLETED,
        releasedAt: new Date(examStartsAt.getTime() - 60 * 60 * 1000),
      },
    });

    await prisma.examProgramme.create({
      data: {
        id: deterministicUuid(`exam-prog:${exam.id}:${pu.programmeId}`),
        examId: exam.id,
        programmeId: pu.programmeId,
      },
    });

    await prisma.invigilatorAssignment.create({
      data: {
        id: deterministicUuid(`invig:${exam.id}:${lecturer.id}`),
        examId: exam.id,
        lecturerId: lecturer.id,
        isLead: true,
      },
    });

    const createdQuestions: Array<{
      id: string;
      type: QuestionType;
      marks: number;
      correctOptionIds: string[];
      wrongOptionIds: string[];
      sampleWrittenAnswer: string;
    }> = [];

    for (let qIdx = 0; qIdx < templates.length; qIdx += 1) {
      const tpl = templates[qIdx];
      const questionId = deterministicUuid(`exam-q:${exam.id}:${qIdx}`);

      const optionRecords = tpl.options.map((opt, optIdx) => ({
        id: deterministicUuid(`exam-q-opt:${questionId}:${optIdx}`),
        text: opt.text,
        isCorrect: opt.isCorrect,
        position: optIdx + 1,
      }));

      const encryptedQuestion = encryptAtRest(
        QUESTION_MASTER_KEY,
        {
          statement: tpl.statement,
          options: optionRecords.map((o) => ({
            id: o.id,
            text: o.text,
            position: o.position,
          })),
        },
        `rest-question:${exam.id}:${questionId}`,
      );

      const correctOptionIds = optionRecords.filter((o) => o.isCorrect).map((o) => o.id);
      const wrongOptionIds = optionRecords.filter((o) => !o.isCorrect).map((o) => o.id);

      const encryptedSecret = encryptAtRest(
        ANSWER_MASTER_KEY,
        { correctOptionIds },
        `answer-secret:${exam.id}:${questionId}`,
      );

      await prisma.examQuestion.create({
        data: {
          id: questionId,
          examId: exam.id,
          statement: '[ENCRYPTED]',
          encryptedPayload: encryptedQuestion.ciphertextWithTagBase64,
          payloadIv: encryptedQuestion.ivBase64,
          isEncrypted: true,
          type: tpl.type,
          marks: tpl.marks,
          position: qIdx + 1,
          options: {
            create: optionRecords.map((o) => ({
              id: o.id,
              text: '[ENCRYPTED]',
              isCorrect: false,
              position: o.position,
            })),
          },
          answerSecret: {
            create: {
              id: deterministicUuid(`exam-q-sec:${questionId}`),
              encryptedSecretPayload: encryptedSecret.ciphertextWithTagBase64,
              secretIv: encryptedSecret.ivBase64,
            },
          },
        },
      });

      createdQuestions.push({
        id: questionId,
        type: tpl.type,
        marks: tpl.marks,
        correctOptionIds,
        wrongOptionIds,
        sampleWrittenAnswer:
          tpl.sampleWrittenAnswer ||
          'Detailed technical explanation covering core principles and analytical evaluation.',
      });
    }

    const bandScores = scoreProfiles[pu.spec.band];
    const questionOrder = createdQuestions.map((q) => q.id);

    for (let sIdx = 0; sIdx < cohortStudents.length; sIdx += 1) {
      const student = cohortStudents[sIdx];
      const targetTotal = bandScores[sIdx % bandScores.length];
      let remainingMarks = targetTotal;

      const attemptId = deterministicUuid(`attempt:${exam.id}:${student.id}`);
      const startedAt = new Date(examStartsAt.getTime() + 3 * 60 * 1000);
      const submittedAt = new Date(startedAt.getTime() + (58 + (sIdx % 25)) * 60 * 1000);
      const markedAt = new Date(submittedAt.getTime() + (6 + (sIdx % 14)) * 60 * 60 * 1000);

      const answerPayloads: Array<{
        id: string;
        questionId: string;
        answerText: string | null;
        selectedOptionIds: string[];
        awardedMarks: number;
        feedback: string | null;
      }> = [];

      for (let qIdx = 0; qIdx < createdQuestions.length; qIdx += 1) {
        const q = createdQuestions[qIdx];
        const award = Math.min(q.marks, Math.max(0, remainingMarks));
        remainingMarks -= award;

        if (q.type === QuestionType.TEXT) {
          const ratio = award / q.marks;
          answerPayloads.push({
            id: deterministicUuid(`ans:${attemptId}:${q.id}`),
            questionId: q.id,
            answerText:
              ratio >= 0.7
                ? q.sampleWrittenAnswer
                : ratio >= 0.4
                  ? `${q.sampleWrittenAnswer.split('.')[0]}. Additional edge-case analysis omitted.`
                  : 'Incomplete definition provided without analytical comparison.',
            selectedOptionIds: [],
            awardedMarks: award,
            feedback:
              ratio >= 0.7
                ? 'Well-structured response covering key theoretical and practical principles.'
                : ratio >= 0.4
                  ? 'Partially correct; expand on analytical derivations and trade-offs.'
                  : 'Insufficient depth on core subject mechanics.',
          });
        } else {
          const gotCorrect = award >= q.marks;
          const selected = gotCorrect
            ? q.correctOptionIds
            : q.wrongOptionIds.length
              ? [q.wrongOptionIds[0]]
              : [];
          answerPayloads.push({
            id: deterministicUuid(`ans:${attemptId}:${q.id}`),
            questionId: q.id,
            answerText: null,
            selectedOptionIds: selected,
            awardedMarks: gotCorrect ? q.marks : 0,
            feedback: null,
          });
        }
      }

      const computedTotal = answerPayloads.reduce((sum, a) => sum + a.awardedMarks, 0);

      await prisma.examAttempt.create({
        data: {
          id: attemptId,
          examId: exam.id,
          studentId: student.id,
          status: AttemptStatus.SUBMITTED,
          questionOrder,
          totalMarks: computedTotal,
          markedAt,
          markedById: lecturer.userId,
          startedAt,
          submittedAt,
          answers: {
            create: answerPayloads,
          },
        },
      });

      if (pu.spec.highAlerts && sIdx < pu.spec.highAlerts) {
        await prisma.proctoringEvent.create({
          data: {
            id: deterministicUuid(`proctor:${attemptId}:1`),
            attemptId,
            eventType: 'TAB_SWITCH_DETECTED',
            severity: EventSeverity.HIGH,
            confidence: 0.94,
            message: 'Browser focus lost repeatedly during active examination window.',
            review: ReviewStatus.CONFIRMED,
            occurredAt: new Date(startedAt.getTime() + 22 * 60 * 1000),
          },
        });
      }

      gradedAttemptsSeeded += 1;
    }

    completedExamsSeeded += 1;
  }

  // 12. Seed live RELEASED exams across schools so students can sit an active exam right away
  const liveOfferings = [
    { key: 'CT201-CCS3301', title: 'CCS 3301 — Live End-of-Semester Practical & Theory Exam' },
    { key: 'EG209-EEE3302', title: 'EEE 3302 — Live Power Systems Protection Assessment' },
    { key: 'BS203-BFC3302', title: 'BFC 3302 — Live Corporate Finance Valuation Exam' },
  ];

  for (const liveSpec of liveOfferings) {
    const livePu = programmeUnitsByKey.get(liveSpec.key);
    if (!livePu || !livePu.spec.lecturerStaff) continue;

    const lecturer = lecturersByStaff.get(livePu.spec.lecturerStaff)!;
    const templates = (UNIT_QUESTION_BANKS[livePu.unitCode] ?? []).slice(0, 4);
    const liveExamId = deterministicUuid(`exam:live:${liveSpec.key}`);
    const liveStart = new Date(now.getTime() - 15 * 60 * 1000);
    const liveEnd = new Date(now.getTime() + 4 * 60 * 60 * 1000);

    await prisma.examAttempt.deleteMany({ where: { examId: liveExamId } });
    await prisma.examQuestion.deleteMany({ where: { examId: liveExamId } });
    await prisma.examProgramme.deleteMany({ where: { examId: liveExamId } });
    await prisma.invigilatorAssignment.deleteMany({ where: { examId: liveExamId } });

    await prisma.exam.upsert({
      where: { id: liveExamId },
      update: {
        institutionId: institution.id,
        unitId: livePu.unitId,
        programmeUnitId: livePu.id,
        createdById: lecturer.userId,
        title: liveSpec.title,
        instructions: 'Read each question carefully. Ensure camera and microphone remain active throughout.',
        durationMinutes: 60,
        startsAt: liveStart,
        endsAt: liveEnd,
        status: ExamStatus.RELEASED,
        releasedAt: liveStart,
      },
      create: {
        id: liveExamId,
        institutionId: institution.id,
        unitId: livePu.unitId,
        programmeUnitId: livePu.id,
        createdById: lecturer.userId,
        title: liveSpec.title,
        instructions: 'Read each question carefully. Ensure camera and microphone remain active throughout.',
        durationMinutes: 60,
        startsAt: liveStart,
        endsAt: liveEnd,
        status: ExamStatus.RELEASED,
        releasedAt: liveStart,
      },
    });

    await prisma.examProgramme.create({
      data: {
        id: deterministicUuid(`exam-prog:${liveExamId}:${livePu.programmeId}`),
        examId: liveExamId,
        programmeId: livePu.programmeId,
      },
    });

    await prisma.invigilatorAssignment.create({
      data: {
        id: deterministicUuid(`invig:${liveExamId}:${lecturer.id}`),
        examId: liveExamId,
        lecturerId: lecturer.id,
        isLead: true,
      },
    });

    for (let qIdx = 0; qIdx < templates.length; qIdx += 1) {
      const tpl = templates[qIdx];
      const questionId = deterministicUuid(`exam-q:${liveExamId}:${qIdx}`);
      const optionRecords = tpl.options.map((opt, optIdx) => ({
        id: deterministicUuid(`exam-q-opt:${questionId}:${optIdx}`),
        text: opt.text,
        isCorrect: opt.isCorrect,
        position: optIdx + 1,
      }));
      const encryptedQuestion = encryptAtRest(
        QUESTION_MASTER_KEY,
        {
          statement: tpl.statement,
          options: optionRecords.map((o) => ({ id: o.id, text: o.text, position: o.position })),
        },
        `rest-question:${liveExamId}:${questionId}`,
      );
      const encryptedSecret = encryptAtRest(
        ANSWER_MASTER_KEY,
        { correctOptionIds: optionRecords.filter((o) => o.isCorrect).map((o) => o.id) },
        `answer-secret:${liveExamId}:${questionId}`,
      );

      await prisma.examQuestion.create({
        data: {
          id: questionId,
          examId: liveExamId,
          statement: '[ENCRYPTED]',
          encryptedPayload: encryptedQuestion.ciphertextWithTagBase64,
          payloadIv: encryptedQuestion.ivBase64,
          isEncrypted: true,
          type: tpl.type,
          marks: tpl.marks,
          position: qIdx + 1,
          options: {
            create: optionRecords.map((o) => ({
              id: o.id,
              text: '[ENCRYPTED]',
              isCorrect: false,
              position: o.position,
            })),
          },
          answerSecret: {
            create: {
              id: deterministicUuid(`exam-q-sec:${questionId}`),
              encryptedSecretPayload: encryptedSecret.ciphertextWithTagBase64,
              secretIv: encryptedSecret.ivBase64,
            },
          },
        },
      });
    }
  }

  console.log('====================================================================');
  console.log(`Institution : ${institution.name} (${institution.slug})`);
  console.log(`Schools     : ${schoolSpecs.length} schools (strictly 1 COD per school)`);
  console.log(`Courses     : ${programmeSpecs.length} programmes across all ${schoolSpecs.length} schools`);
  console.log(`Units       : ${unitSpecs.length} units across ${offeringSpecs.length} course offerings`);
  console.log(`CoDs        : ${codSpecs.length} approved COD accounts (1 per school)`);
  console.log(`Lecturers   : ${lecturerSpecs.length} approved lecturer accounts across all schools`);
  console.log(`Students    : ${studentSpecs.length} approved students across all schools & courses`);
  console.log(`Exams       : ${completedExamsSeeded} completed & graded exams (${gradedAttemptsSeeded} graded scripts) + ${liveOfferings.length} live exams`);
  console.log('--------------------------------------------------------------------');
  console.log(`Admin Login : ${adminEmail} | Password: ${adminPassword}`);
  console.log(`COD (SCI)   : MUST-COD-001 (Dr. Amos Chege Kirongo) | Password: ${demoPassword}`);
  console.log(`COD (SEA)   : MUST-COD-003 (Eng. Dr. David Mwangi) | Password: ${demoPassword}`);
  console.log(`COD (SBE)   : MUST-COD-004 (Dr. Beatrice Kagendo) | Password: ${demoPassword}`);
  console.log(`COD (SPAS)  : MUST-COD-005 (Prof. Samson Kinyua) | Password: ${demoPassword}`);
  console.log(`COD (SHS)   : MUST-COD-006 (Dr. Mercy Nkirote) | Password: ${demoPassword}`);
  console.log('====================================================================');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
