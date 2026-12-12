-- Meru University of Science and Technology (MUST) User Policy & Data Migration
-- Run against PostgreSQL, MySQL, or SQLite if your system uses a relational database.

-- 1. Update existing student emails to <firstname><6digits>@students.must.ac.ke matching their reg_number serial
UPDATE users
SET email = LOWER(SPLIT_PART(name, ' ', 1)) || SUBSTRING(reg_number FROM '[0-9]{6}') || '@students.must.ac.ke'
WHERE role = 'student'
  AND reg_number ~ '^[A-Z]{2}[0-9]{3}/[0-9]{6}/[0-9]{2}$';

-- 2. Update existing COD emails to cod<department>@must.ac.ke
UPDATE users
SET email = 'cod' || LOWER(REGEXP_REPLACE(department, '[^a-zA-Z]', '', 'g')) || '@must.ac.ke'
WHERE role = 'cod'
  AND department IS NOT NULL;

-- 3. Update existing lecturer emails to <firstinitial><lastname>@must.ac.ke
UPDATE users
SET email = LOWER(SUBSTRING(name, 1, 1) || REGEXP_REPLACE(name, '^.*\s+', '')) || '@must.ac.ke'
WHERE role = 'lecturer'
  AND email NOT LIKE '%@must.ac.ke';

-- 4. Insert/Upsert canonical MUST CODs, Lecturers, and Students
INSERT INTO users (id, name, role, email, reg_number, course, department, staff_id, status)
VALUES
  ('cod-cs-001', 'Dr. Stephen Mutua Makau', 'cod', 'codcomputerscience@must.ac.ke', NULL, NULL, 'Computer Science', 'MUST/ACA/0114', 'active'),
  ('cod-it-002', 'Dr. Samson Munialo', 'cod', 'codit@must.ac.ke', NULL, NULL, 'Information Technology', 'MUST/ACA/0142', 'active'),
  ('cod-csf-003', 'Mr. Anthony Irungu', 'cod', 'codcybersecurity@must.ac.ke', NULL, NULL, 'Computer Security and Forensics', 'MUST/ACA/0189', 'active'),
  ('lec-001', 'Dr. Amos Chege Kirongo', 'lecturer', 'akirongo@must.ac.ke', NULL, NULL, 'Computer Science', 'MUST/ACA/0203', 'active'),
  ('lec-002', 'Ms. Faith Nkirote Mwenda', 'lecturer', 'fmwenda@must.ac.ke', NULL, NULL, 'Information Technology', 'MUST/ACA/0247', 'active'),
  ('lec-003', 'Mr. Kelvin Mutugi Kinyua', 'lecturer', 'kkinyua@must.ac.ke', NULL, NULL, 'Computer Security and Forensics', 'MUST/ACA/0291', 'active'),
  ('stu-ct206-001', 'Johnstone Mutua', 'student', 'johnstone119916@students.must.ac.ke', 'CT206/119916/24', 'BSc Computer Security and Forensics', 'Computer Security and Forensics', NULL, 'active'),
  ('stu-ct201-004', 'Denis Mwangi Kuria', 'student', 'denis113408@students.must.ac.ke', 'CT201/113408/23', 'BSc Computer Science', 'Computer Science', NULL, 'active'),
  ('stu-ct203-007', 'Brian Kiprop Rotich', 'student', 'brian118204@students.must.ac.ke', 'CT203/118204/24', 'BSc Information Technology', 'Information Technology', NULL, 'active')
ON CONFLICT (id) DO UPDATE SET
  email = EXCLUDED.email,
  reg_number = EXCLUDED.reg_number,
  course = EXCLUDED.course,
  department = EXCLUDED.department;
