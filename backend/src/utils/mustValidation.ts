// Meru University of Science and Technology (MUST) Registration & Email Policy Validator
// Enforces official MUST registration number formats and institutional email rules for Students, Lecturers, and CODs.

export type MustUserRole = 'student' | 'lecturer' | 'cod';

export interface MustValidationInput {
  role: MustUserRole | string;
  email: string;
  regNumber?: string;
  staffId?: string;
  course?: string;
  programmeCode?: string | null;
  yearOfStudy?: number;
  academicYear?: number;
  admissionYear?: string | number;
  department?: string;
}

export interface MustValidationResult {
  valid: boolean;
  error?: string;
  normalizedEmail?: string;
  normalizedRegNumber?: string;
  inferredCourse?: string;
  inferredAdmissionYear?: number;
}

export const MUST_COURSE_CODES: Record<string, string> = {
  // School of Computing and Informatics (SCI)
  'BSc Computer Science': 'CT201',
  'BSc in Computer Science': 'CT201',
  'Computer Science': 'CT201',
  'BSc Computer Technology': 'CT202',
  'BSc in Computer Technology': 'CT202',
  'Bachelor of Science in Computer Technology': 'CT202',
  'Computer Technology': 'CT202',
  'BSc Information Technology': 'CT203',
  'BSc in Information Technology': 'CT203',
  'Bachelor of Science in Information Technology': 'CT203',
  'Information Technology': 'CT203',
  'BSc Data Science': 'CT204',
  'BSc in Data Science': 'CT204',
  'Data Science': 'CT204',
  'BSc Information Science': 'CT205',
  'BSc in Information Science': 'CT205',
  'Information Science': 'CT205',
  'BSc Computer Security and Forensics': 'CT206',
  'Bachelor of Science in Computer Science': 'CT201',
  'Bachelor of Science in Data Science': 'CT204',
  'Bachelor of Science in Computer Security and Forensics': 'CT206',
  'Bachelor of Science in Public Health': 'HS201',
  'Bachelor of Science in Nursing': 'NS201',
  'BSc in Computer Security and Forensics': 'CT206',
  'Computer Security and Forensics': 'CT206',
  'Computer Forensics': 'CT206',
  'BSc Business Information Technology': 'CT207',
  'BSc in Business Information Technology': 'CT207',
  'Bachelor of Business Information Technology (BBIT)': 'CT207',
  'Business Information Technology': 'CT207',
  'BBIT': 'CT207',
  'BSc Communication and Journalism': 'CT208',
  'Bachelor of Communication and Journalism': 'CT208',
  'Diploma in Information Communication Technician': 'CT102',
  'Diploma in ICT': 'CT102',

  // School of Business and Economics (SBE)
  'Bachelor of Business Administration': 'BS201',
  'BBA': 'BS201',
  'BSc Human Resource Management': 'BS202',
  'Bachelor of Commerce': 'BS203',
  'Bachelor of Commerce (Finance and Accounting)': 'BE201',
  'BCom': 'BS203',
  'BSc Finance': 'BS205',
  'BSc Economics': 'BS207',
  'Bachelor of Science in Economics': 'BE202',
  'Bachelor of Purchasing and Supplies Management': 'BS209',
  'Bachelor of Procurement and Logistics Management': 'BS209',

  // School of Engineering and Architecture (SEA)
  'BTech Civil Engineering': 'EG201',
  'Bachelor of Technology in Civil Engineering': 'EG203',
  'BTech Mechanical Engineering': 'EG202',
  'Bachelor of Technology in Mechanical Engineering': 'EG202',
  'BTech Electrical and Electronic Engineering': 'EG209',
  'Bachelor of Technology in Electrical and Electronic Engineering': 'EG201',

  // School of Pure and Applied Sciences (SPAS)
  'BSc Statistics': 'SC203',
  'BSc Actuarial Science': 'SC204',
  'Bachelor of Science in Actuarial Science': 'AS201',
  'BSc Mathematics and Computer Science': 'SC205',
  'Bachelor of Science in Mathematics and Computer Science': 'AS202',

  // School of Education (SED)
  'BEd Science': 'ED201',
  'Bachelor of Education (Science)': 'ED201',
  'BEd Technology': 'ED202',
  'BEd Arts': 'ED203',
  'Bachelor of Education (Arts)': 'ED203',

  // School of Health Sciences & Nursing
  'BSc Public Health': 'HS201',
  'BSc Community Health and Development': 'HS202',
  'BSc Nursing': 'NS201',
};

export const MUST_CODE_TO_COURSE: Record<string, string> = {
  CT201: 'BSc Computer Science',
  CT202: 'BSc Computer Technology',
  CT203: 'BSc Information Technology',
  CT204: 'BSc Data Science',
  CT205: 'BSc Information Science',
  CT206: 'BSc Computer Security and Forensics',
  CT207: 'BSc Business Information Technology',
  CT208: 'BSc Communication and Journalism',
  CT102: 'Diploma in ICT',
  BS201: 'Bachelor of Business Administration',
  BS202: 'BSc Human Resource Management',
  BS203: 'Bachelor of Commerce',
  BS205: 'BSc Finance',
  BS207: 'BSc Economics',
  BS209: 'Bachelor of Purchasing and Supplies Management',
  BE201: 'Bachelor of Commerce (Finance and Accounting)',
  BE202: 'Bachelor of Science in Economics',
  EG201: 'BTech Civil Engineering',
  EG202: 'BTech Mechanical Engineering',
  EG203: 'Bachelor of Technology in Civil Engineering',
  EG209: 'BTech Electrical and Electronic Engineering',
  SC203: 'BSc Statistics',
  SC204: 'BSc Actuarial Science',
  SC205: 'BSc Mathematics and Computer Science',
  AS201: 'Bachelor of Science in Actuarial Science',
  AS202: 'Bachelor of Science in Mathematics and Computer Science',
  ED201: 'BEd Science',
  ED202: 'BEd Technology',
  ED203: 'BEd Arts',
  HS201: 'BSc Public Health',
  HS202: 'BSc Community Health and Development',
  NS201: 'BSc Nursing',
};

const VALID_ADMISSION_YEARS = ['20', '21', '22', '23', '24', '25', '26', '27'];

export function getCourseCode(courseName?: string, explicitProgrammeCode?: string | null): string | undefined {
  if (explicitProgrammeCode && /^[A-Z]{2}\d{3}$/i.test(explicitProgrammeCode.trim())) {
    return explicitProgrammeCode.trim().toUpperCase();
  }
  if (!courseName) return undefined;
  const trimmed = courseName.trim();
  if (MUST_COURSE_CODES[trimmed]) return MUST_COURSE_CODES[trimmed];
  const lower = trimmed.toLowerCase();
  for (const [key, code] of Object.entries(MUST_COURSE_CODES)) {
    if (key.toLowerCase() === lower) return code;
  }
  return undefined;
}

export function validateMustUser(input: MustValidationInput): MustValidationResult {
  const role = String(input.role || '').trim().toLowerCase() as MustUserRole;
  const email = String(input.email || '').trim().toLowerCase();

  if (!email) {
    return { valid: false, error: 'Institutional email address is required.' };
  }

  if (role === 'student') {
    const rawReg = String(input.regNumber || '').trim();
    if (!rawReg) {
      return { valid: false, error: 'Registration number is required.' };
    }

    const reg = rawReg.toUpperCase();
    if (/\s/.test(reg)) {
      return {
        valid: false,
        error: `Invalid registration number "${rawReg}": spaces are not allowed. Expected format: COURSE/6-DIGITS/YY (e.g., CT206/119916/24).`,
      };
    }

    const regMatch = reg.match(/^([A-Z]{2}\d{3})\/(\d{6})\/(\d{2})$/);
    if (!regMatch) {
      return {
        valid: false,
        error: `Invalid MUST registration number "${rawReg}". Expected format: COURSE/6-DIGITS/YY (e.g., CT206/119916/24 — 2-letter & 3-digit course code, 6-digit serial, and 2-digit intake year).`,
      };
    }

    const [, courseCode, serialDigits, yearSuffix] = regMatch;
    const explicitProgCode = input.programmeCode ? input.programmeCode.trim().toUpperCase() : undefined;

    if (!MUST_CODE_TO_COURSE[courseCode] && explicitProgCode !== courseCode) {
      return {
        valid: false,
        error: `Unrecognized MUST course prefix "${courseCode}" in registration number. Valid examples: CT201 (Computer Science), CT203 (IT), CT204 (Data Science), CT206 (Security & Forensics).`,
      };
    }

    if (!VALID_ADMISSION_YEARS.includes(yearSuffix)) {
      return {
        valid: false,
        error: `Invalid intake year suffix "/${yearSuffix}" in registration number. Expected a valid intake year (e.g., /22, /23, /24, /25, /26).`,
      };
    }

    if (input.course || explicitProgCode) {
      const expectedCode = getCourseCode(input.course, explicitProgCode);
      if (expectedCode && expectedCode !== courseCode) {
        return {
          valid: false,
          error: `Selected programme "${input.course ?? expectedCode}" requires registration prefix ${expectedCode}, but you entered ${courseCode}.`,
        };
      }
    }

    if (input.admissionYear !== undefined && input.admissionYear !== '') {
      const expectedYY = String(input.admissionYear).trim().slice(-2);
      if (expectedYY !== yearSuffix) {
        return {
          valid: false,
          error: `Admission year (${input.admissionYear}) does not match registration suffix /${yearSuffix}.`,
        };
      }
    }

    if (input.academicYear && input.yearOfStudy) {
      const intakeFullYear = 2000 + parseInt(yearSuffix, 10);
      const expectedIntake = input.academicYear - (input.yearOfStudy - 1);
      if (Math.abs(intakeFullYear - expectedIntake) > 2) {
        return {
          valid: false,
          error: `Intake year 20${yearSuffix} in your registration number does not align with Year ${input.yearOfStudy} in academic year ${input.academicYear}.`,
        };
      }
    }

    const serialEmailMatch = email.match(/^([a-z]{2,30}(?:\.[a-z]{2,30})?)(\d{6})@students\.must\.ac\.ke$/);
    const nameEmailMatch = email.match(/^([a-z]{2,30})\.([a-z]{2,30})@students\.must\.ac\.ke$/);

    if (!serialEmailMatch && !nameEmailMatch) {
      return {
        valid: false,
        error: `Student email must follow MUST format: <firstname>${serialDigits}@students.must.ac.ke or <firstname>.<lastname>@students.must.ac.ke.`,
      };
    }

    if (serialEmailMatch) {
      const emailSerial = serialEmailMatch[2];
      if (emailSerial !== serialDigits) {
        return {
          valid: false,
          error: `Student email serial (${emailSerial}) must match your registration number serial (${serialDigits}).`,
        };
      }
    }

    return {
      valid: true,
      normalizedEmail: email,
      normalizedRegNumber: reg,
      inferredCourse: MUST_CODE_TO_COURSE[courseCode] ?? input.course,
      inferredAdmissionYear: 2000 + parseInt(yearSuffix, 10),
    };
  }

  if (role === 'lecturer') {
    const lecturerRegex = /^(?!cod)[a-z]{2,30}(\.[a-z]{2,30})?@must\.ac\.ke$/;
    if (!lecturerRegex.test(email)) {
      return {
        valid: false,
        error: 'Lecturer email must follow MUST staff format (e.g., smunialo@must.ac.ke or samson.munialo@must.ac.ke).',
      };
    }
    return { valid: true, normalizedEmail: email };
  }

  if (role === 'cod') {
    const codRegex = /^cod[a-z]{2,30}@must\.ac\.ke$/;
    if (!codRegex.test(email)) {
      return {
        valid: false,
        error: 'COD email must follow MUST departmental format: cod<department>@must.ac.ke (e.g., codcomputerscience@must.ac.ke).',
      };
    }
    return { valid: true, normalizedEmail: email };
  }

  return {
    valid: false,
    error: `Unsupported user role "${input.role}". Must be student, lecturer, or cod.`,
  };
}
