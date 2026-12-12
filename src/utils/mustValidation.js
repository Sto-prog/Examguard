// Meru University of Science and Technology (MUST) Registration & Email Policy Validator (JS)

export const MUST_COURSE_CODES = {
  "BSc Computer Science": "CT201",
  "BSc in Computer Science": "CT201",
  "Computer Science": "CT201",
  "BSc Computer Technology": "CT202",
  "BSc in Computer Technology": "CT202",
  "Computer Technology": "CT202",
  "BSc Information Technology": "CT203",
  "BSc in Information Technology": "CT203",
  "Information Technology": "CT203",
  "BSc Data Science": "CT204",
  "BSc in Data Science": "CT204",
  "Data Science": "CT204",
  "BSc Information Science": "CT205",
  "BSc in Information Science": "CT205",
  "Information Science": "CT205",
  "BSc Computer Security and Forensics": "CT206",
  "BSc in Computer Security and Forensics": "CT206",
  "Computer Security and Forensics": "CT206",
  "Computer Forensics": "CT206",
  "BSc Business Information Technology": "CT207",
  "BSc in Business Information Technology": "CT207",
  "Business Information Technology": "CT207",
  "BBIT": "CT207",
  "BSc Communication and Journalism": "CT208",
  "Diploma in Information Communication Technician": "CT102",
  "Diploma in ICT": "CT102",
  "Bachelor of Business Administration": "BS201",
  "BBA": "BS201",
  "BSc Human Resource Management": "BS202",
  "Bachelor of Commerce": "BS203",
  "BCom": "BS203",
  "BSc Finance": "BS205",
  "BSc Economics": "BS207",
  "Bachelor of Purchasing and Supplies Management": "BS209",
  "BTech Civil Engineering": "EG201",
  "BTech Mechanical Engineering": "EG202",
  "BTech Electrical and Electronic Engineering": "EG209",
  "BSc Statistics": "SC203",
  "BSc Actuarial Science": "SC204",
  "BSc Mathematics and Computer Science": "SC205",
  "BEd Science": "ED201",
  "BEd Technology": "ED202",
  "BEd Arts": "ED203",
  "BSc Public Health": "HS201",
  "BSc Community Health and Development": "HS202",
  "BSc Nursing": "NS201",
};

export const MUST_CODE_TO_COURSE = {
  CT201: "BSc Computer Science",
  CT202: "BSc Computer Technology",
  CT203: "BSc Information Technology",
  CT204: "BSc Data Science",
  CT205: "BSc Information Science",
  CT206: "BSc Computer Security and Forensics",
  CT207: "BSc Business Information Technology",
  CT208: "BSc Communication and Journalism",
  CT102: "Diploma in ICT",
  BS201: "Bachelor of Business Administration",
  BS202: "BSc Human Resource Management",
  BS203: "Bachelor of Commerce",
  BS205: "BSc Finance",
  BS207: "BSc Economics",
  BS209: "Bachelor of Purchasing and Supplies Management",
  EG201: "BTech Civil Engineering",
  EG202: "BTech Mechanical Engineering",
  EG209: "BTech Electrical and Electronic Engineering",
  SC203: "BSc Statistics",
  SC204: "BSc Actuarial Science",
  SC205: "BSc Mathematics and Computer Science",
  ED201: "BEd Science",
  ED202: "BEd Technology",
  ED203: "BEd Arts",
  HS201: "BSc Public Health",
  HS202: "BSc Community Health and Development",
  NS201: "BSc Nursing",
};

const VALID_ADMISSION_YEARS = ["20", "21", "22", "23", "24", "25", "26"];

export function getCourseCode(courseName) {
  if (!courseName) return undefined;
  const trimmed = courseName.trim();
  if (MUST_COURSE_CODES[trimmed]) return MUST_COURSE_CODES[trimmed];
  const lower = trimmed.toLowerCase();
  for (const [key, code] of Object.entries(MUST_COURSE_CODES)) {
    if (key.toLowerCase() === lower) return code;
  }
  return undefined;
}

export function validateMustUser(input) {
  const role = String(input.role || "").trim().toLowerCase();
  const email = String(input.email || "").trim().toLowerCase();

  if (!email) {
    return { valid: false, error: "Institutional email address is required." };
  }

  if (role === "student") {
    const reg = String(input.regNumber || "").trim().toUpperCase();
    const regMatch = reg.match(/^([A-Z]{2}\d{3})\/(\d{6})\/(\d{2})$/);
    if (!regMatch) {
      return {
        valid: false,
        error: "Invalid MUST registration number. Expected format: COURSE/6-DIGITS/YY (e.g., CT206/119916/24).",
      };
    }

    const [, courseCode, serialDigits, yearSuffix] = regMatch;

    if (!MUST_CODE_TO_COURSE[courseCode]) {
      return {
        valid: false,
        error: `Unrecognized MUST course prefix "${courseCode}".`,
      };
    }

    if (!VALID_ADMISSION_YEARS.includes(yearSuffix)) {
      return {
        valid: false,
        error: `Invalid intake year suffix "/${yearSuffix}".`,
      };
    }

    if (input.course) {
      const expectedCode = getCourseCode(input.course);
      if (expectedCode && expectedCode !== courseCode) {
        return {
          valid: false,
          error: `Course "${input.course}" requires prefix ${expectedCode}, but got ${courseCode}.`,
        };
      }
    }

    if (input.admissionYear !== undefined && input.admissionYear !== "") {
      const expectedYY = String(input.admissionYear).trim().slice(-2);
      if (expectedYY !== yearSuffix) {
        return {
          valid: false,
          error: `Admission year (${input.admissionYear}) does not match registration suffix /${yearSuffix}.`,
        };
      }
    }

    const serialEmailMatch = email.match(/^([a-z]{2,30})(\d{6})@students\.must\.ac\.ke$/);
    const nameEmailMatch = email.match(/^([a-z]{2,30})\.([a-z]{2,30})@students\.must\.ac\.ke$/);

    if (!serialEmailMatch && !nameEmailMatch) {
      return {
        valid: false,
        error: `Student email must follow MUST format: <firstname>${serialDigits}@students.must.ac.ke.`,
      };
    }

    if (serialEmailMatch && serialEmailMatch[2] !== serialDigits) {
      return {
        valid: false,
        error: `Student email serial (${serialEmailMatch[2]}) must match registration number serial (${serialDigits}).`,
      };
    }

    return {
      valid: true,
      normalizedEmail: email,
      normalizedRegNumber: reg,
      inferredCourse: MUST_CODE_TO_COURSE[courseCode],
      inferredAdmissionYear: 2000 + parseInt(yearSuffix, 10),
    };
  }

  if (role === "lecturer") {
    const lecturerRegex = /^(?!cod)[a-z]{2,30}(\.[a-z]{2,30})?@must\.ac\.ke$/;
    if (!lecturerRegex.test(email)) {
      return {
        valid: false,
        error: "Lecturer email must follow MUST staff format (e.g., smunialo@must.ac.ke).",
      };
    }
    return { valid: true, normalizedEmail: email };
  }

  if (role === "cod") {
    const codRegex = /^cod[a-z]{2,30}@must\.ac\.ke$/;
    if (!codRegex.test(email)) {
      return {
        valid: false,
        error: "COD email must follow MUST departmental format: cod<department>@must.ac.ke.",
      };
    }
    return { valid: true, normalizedEmail: email };
  }

  return { valid: false, error: `Unsupported user role "${input.role}".` };
}
