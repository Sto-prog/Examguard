// Meru University of Science and Technology (MUST) Compliant Users Dataset
import { MustUserRole } from "../utils/mustValidation";

export interface MustUserRecord {
  id: string;
  name: string;
  role: MustUserRole;
  email: string;
  regNumber?: string;
  course?: string;
  courseCode?: string;
  admissionYear?: number;
  department?: string;
  staffId?: string;
  status: "active" | "inactive";
}

export const MUST_USERS: MustUserRecord[] = [
  {
    "id": "cod-cs-001",
    "name": "Dr. Stephen Mutua Makau",
    "role": "cod",
    "department": "Computer Science",
    "email": "codcomputerscience@must.ac.ke",
    "staffId": "MUST/ACA/0114",
    "status": "active"
  },
  {
    "id": "cod-it-002",
    "name": "Dr. Samson Munialo",
    "role": "cod",
    "department": "Information Technology",
    "email": "codit@must.ac.ke",
    "staffId": "MUST/ACA/0142",
    "status": "active"
  },
  {
    "id": "cod-csf-003",
    "name": "Mr. Anthony Irungu",
    "role": "cod",
    "department": "Computer Security and Forensics",
    "email": "codcybersecurity@must.ac.ke",
    "staffId": "MUST/ACA/0189",
    "status": "active"
  },
  {
    "id": "cod-ds-004",
    "name": "Dr. Grace Makena Gitonga",
    "role": "cod",
    "department": "Data Science",
    "email": "coddatascience@must.ac.ke",
    "staffId": "MUST/ACA/0211",
    "status": "active"
  },
  {
    "id": "lec-001",
    "name": "Dr. Amos Chege Kirongo",
    "role": "lecturer",
    "department": "Computer Science",
    "email": "akirongo@must.ac.ke",
    "staffId": "MUST/ACA/0203",
    "status": "active"
  },
  {
    "id": "lec-002",
    "name": "Ms. Faith Nkirote Mwenda",
    "role": "lecturer",
    "department": "Information Technology",
    "email": "fmwenda@must.ac.ke",
    "staffId": "MUST/ACA/0247",
    "status": "active"
  },
  {
    "id": "lec-003",
    "name": "Mr. Kelvin Mutugi Kinyua",
    "role": "lecturer",
    "department": "Computer Security and Forensics",
    "email": "kkinyua@must.ac.ke",
    "staffId": "MUST/ACA/0291",
    "status": "active"
  },
  {
    "id": "lec-004",
    "name": "Dr. Peter Mwangi Njoroge",
    "role": "lecturer",
    "department": "Computer Science",
    "email": "pnjoroge@must.ac.ke",
    "staffId": "MUST/ACA/0308",
    "status": "active"
  },
  {
    "id": "lec-005",
    "name": "Mrs. Catherine Kawira Muriithi",
    "role": "lecturer",
    "department": "Information Science",
    "email": "cmuriithi@must.ac.ke",
    "staffId": "MUST/ACA/0329",
    "status": "active"
  },
  {
    "id": "stu-ct206-001",
    "name": "Johnstone Mutua",
    "role": "student",
    "course": "BSc Computer Security and Forensics",
    "courseCode": "CT206",
    "admissionYear": 2024,
    "regNumber": "CT206/119916/24",
    "email": "johnstone119916@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct206-002",
    "name": "Collins Omondi Otieno",
    "role": "student",
    "course": "BSc Computer Security and Forensics",
    "courseCode": "CT206",
    "admissionYear": 2024,
    "regNumber": "CT206/119942/24",
    "email": "collins119942@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct206-003",
    "name": "Esther Wanjiku Njoroge",
    "role": "student",
    "course": "BSc Computer Security and Forensics",
    "courseCode": "CT206",
    "admissionYear": 2025,
    "regNumber": "CT206/122410/25",
    "email": "esther122410@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct201-004",
    "name": "Denis Mwangi Kuria",
    "role": "student",
    "course": "BSc Computer Science",
    "courseCode": "CT201",
    "admissionYear": 2023,
    "regNumber": "CT201/113408/23",
    "email": "denis113408@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct201-005",
    "name": "Abigael Chepkoech Korir",
    "role": "student",
    "course": "BSc Computer Science",
    "courseCode": "CT201",
    "admissionYear": 2024,
    "regNumber": "CT201/118019/24",
    "email": "abigael118019@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct202-006",
    "name": "Sharon Kawira Murithi",
    "role": "student",
    "course": "BSc Computer Technology",
    "courseCode": "CT202",
    "admissionYear": 2023,
    "regNumber": "CT202/114192/23",
    "email": "sharon114192@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct203-007",
    "name": "Brian Kiprop Rotich",
    "role": "student",
    "course": "BSc Information Technology",
    "courseCode": "CT203",
    "admissionYear": 2024,
    "regNumber": "CT203/118204/24",
    "email": "brian118204@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct203-008",
    "name": "Lilian Muthoni Kamau",
    "role": "student",
    "course": "BSc Information Technology",
    "courseCode": "CT203",
    "admissionYear": 2025,
    "regNumber": "CT203/121887/25",
    "email": "lilian121887@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct204-009",
    "name": "Mercy Chebet Langat",
    "role": "student",
    "course": "BSc Data Science",
    "courseCode": "CT204",
    "admissionYear": 2024,
    "regNumber": "CT204/119044/24",
    "email": "mercy119044@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct205-010",
    "name": "Victor Mutembei Kathurima",
    "role": "student",
    "course": "BSc Information Science",
    "courseCode": "CT205",
    "admissionYear": 2024,
    "regNumber": "CT205/119381/24",
    "email": "victor119381@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct207-011",
    "name": "Kevin Kiplagat Bett",
    "role": "student",
    "course": "BSc Business Information Technology",
    "courseCode": "CT207",
    "admissionYear": 2025,
    "regNumber": "CT207/123109/25",
    "email": "kevin123109@students.must.ac.ke",
    "status": "active"
  },
  {
    "id": "stu-ct102-012",
    "name": "Cynthia Nekesa Wekesa",
    "role": "student",
    "course": "Diploma in ICT",
    "courseCode": "CT102",
    "admissionYear": 2025,
    "regNumber": "CT102/121045/25",
    "email": "cynthia121045@students.must.ac.ke",
    "status": "active"
  }
];
