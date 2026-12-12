const KNOWN_WEAK_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'password1234',
  '123456', '1234567', '12345678', '123456789', '1234567890',
  'qwerty', 'qwerty123', 'qwertyuiop', '1q2w3e4r', '1qaz2wsx',
  'admin', 'admin123', 'administrator', 'welcome', 'welcome1', 'welcome123',
  'letmein', 'iloveyou', 'monkey', 'dragon', 'master', 'sunshine',
  'princess', 'football', 'baseball', 'shadow', 'superman', 'trustno1',
  'passw0rd', 'p@ssw0rd', 'p@ssword', 'changeme', 'abc123', 'abc12345',
  '111111', '000000', '123123', '654321', '987654321',
  'examguard', 'examguard123', 'examguard2026', 'student', 'student123',
  'lecturer', 'lecturer123', 'cod123', 'meru', 'meru123', 'meru2026',
  'kenya', 'kenya123', 'nairobi', 'nairobi123',
]);

export function validateStrongPassword(
  password: string,
  context?: { email?: string; regNumber?: string },
): string | null {
  const pw = String(password || '');
  const lower = pw.toLowerCase().trim();
  const normalizedLeet = lower
    .replace(/@/g, 'a')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/\$/g, 's')
    .replace(/5/g, 's')
    .replace(/7/g, 't');

  if (!pw || pw.length < 10) {
    return 'Password must be at least 10 characters long.';
  }
  if (KNOWN_WEAK_PASSWORDS.has(lower) || KNOWN_WEAK_PASSWORDS.has(normalizedLeet)) {
    return 'This is a known weak password. Please choose a stronger password.';
  }
  if (
    /(?:01234|12345|23456|34567|45678|56789|98765|87654|76543|65432|54321|qwerty|asdfgh|zxcvbn|abcde)/i.test(
      pw,
    ) ||
    /(.)\1{3,}/.test(pw)
  ) {
    return 'Avoid predictable sequences or repeated characters.';
  }
  if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
    return 'Include at least one uppercase letter, one lowercase letter, one number, and one special character.';
  }
  if (context?.email) {
    const localPart = String(context.email).split('@')[0]?.toLowerCase();
    if (localPart && localPart.length >= 4 && lower.includes(localPart)) {
      return 'Password cannot contain your email address.';
    }
  }
  if (context?.regNumber) {
    const cleanReg = String(context.regNumber).replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (cleanReg.length >= 4 && lower.replace(/[^a-zA-Z0-9]/g, '').includes(cleanReg)) {
      return 'Password cannot contain your registration number.';
    }
  }
  return null;
}
