# Meru University (MUST) Multi-School Seed Data & Demo Credentials

All accounts below are pre-seeded with `status = ACTIVE`, verified emails, and confirmed unit enrollments. Re-running `npx prisma db seed` also automatically removes any duplicate CODs (such as the extra COD previously in School of Computing and Informatics) so each school has **strictly one COD**.

## 1. Administrative & COD Credentials (1 COD per School)

| Role | School | Login Identifier | Name | Password |
| :--- | :--- | :--- | :--- | :--- |
| **Admin** | Institution-wide | `admin@must.ac.ke` | MUST System Administrator | `Admin@MUST2026!` |
| **COD** | School of Computing and Informatics (`SCI`) | `MUST-COD-001` | Dr. Amos Chege Kirongo | `ExamGuard@2026` |
| **COD** | School of Engineering and Architecture (`SEA`) | `MUST-COD-003` | Eng. Dr. David Mwangi | `ExamGuard@2026` |
| **COD** | School of Business and Economics (`SBE`) | `MUST-COD-004` | Dr. Beatrice Kagendo | `ExamGuard@2026` |
| **COD** | School of Pure and Applied Sciences (`SPAS`) | `MUST-COD-005` | Prof. Samson Kinyua | `ExamGuard@2026` |
| **COD** | School of Health Sciences (`SHS`) | `MUST-COD-006` | Dr. Mercy Nkirote | `ExamGuard@2026` |

## 2. Sample Lecturer Credentials Across All 5 Schools

| School | Login Identifier | Name | Assigned Units | Performance Profile | Password |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SCI** | `MUST-LEC-101` | Dr. Stephen Mburu | `CSF 3302` (`CT201`, `CT203`) | Excelling | `ExamGuard@2026` |
| **SCI** | `MUST-LEC-106` | Mr. Kelvin Mutuma | `CCS 3304` (`CT201`), `CCS 3201` (`CT205`) | Flagged / Failing | `ExamGuard@2026` |
| **SEA** | `MUST-LEC-201` | Eng. Dr. Samuel Kariuki | `EEE 3201` (`EG201`), `ECE 3202` (`EG203`) | Excelling | `ExamGuard@2026` |
| **SEA** | `MUST-LEC-204` | Eng. Dennis Kiprop | `EME 3201` (`EG201`) | Flagged / Failing | `ExamGuard@2026` |
| **SBE** | `MUST-LEC-301` | Dr. Catherine Wambui | `BFC 3302` (`BE201`), `BEC 3204` (`BE202`) | Excelling / Average | `ExamGuard@2026` |
| **SBE** | `MUST-LEC-303` | Mr. Timothy Omondi | `BFC 3302` (`BE202`) | Flagged / Failing | `ExamGuard@2026` |
| **SPAS** | `MUST-LEC-401` | Dr. Elizabeth Chepkoech | `SMA 3201` (`AS201`), `SMA 3302` (`AS202`) | Excelling / Average | `ExamGuard@2026` |
| **SPAS** | `MUST-LEC-403` | Ms. Vivian Achieng | `SMA 3201` (`AS202`) | Flagged / Failing | `ExamGuard@2026` |
| **SHS** | `MUST-LEC-501` | Dr. Florence Makena | `HPH 3201` (`HS201`), `HPH 3303` (`HS201`) | Excelling | `ExamGuard@2026` |
| **SHS** | `MUST-LEC-502` | Mr. Nicholas Kiplagat | `HPH 3201` (`HS202`), `HNS 3202` (`HS202`) | Average / Excelling | `ExamGuard@2026` |

## 3. Sample Student Credentials Across All 5 Schools (With Graded Exams)

| School | Course | Login Identifier | Name | Year | Password |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SCI** | B.Sc. Computer Science (`CT201`) | `CT201/108421/23` | Brian Mungai | Year 3 | `ExamGuard@2026` |
| **SCI** | B.Sc. Information Technology (`CT202`) | `CT202/109114/23` | Daniel Mwenda Kobia | Year 3 | `ExamGuard@2026` |
| **SCI** | B.Sc. Computer Security & Forensics (`CT203`) | `CT203/110205/23` | Emmanuel Kiplagat Tanui | Year 3 | `ExamGuard@2026` |
| **SCI** | B.Sc. Data Science (`CT204`) | `CT204/111310/23` | Victorine Nyaboke Ombati | Year 3 | `ExamGuard@2026` |
| **SCI** | B.Sc. Computer Technology (`CT205`) | `CT205/114501/24` | Kelvin Mwangi Thuo | Year 2 | `ExamGuard@2026` |
| **SEA** | B.Tech. Electrical & Electronic Eng. (`EG201`) | `EG201/105201/23` | Kelvin Mutua Kilonzo | Year 3 | `ExamGuard@2026` |
| **SEA** | B.Tech. Mechanical Engineering (`EG202`) | `EG202/105301/23` | Edwin Kiprotich Yegon | Year 3 | `ExamGuard@2026` |
| **SEA** | B.Tech. Civil Engineering (`EG203`) | `EG203/105401/23` | Martin Mwangi Waweru | Year 3 | `ExamGuard@2026` |
| **SBE** | Bachelor of Commerce (`BE201`) | `BE201/106101/23` | Pauline Njeri Mbugua | Year 3 | `ExamGuard@2026` |
| **SBE** | B.Sc. Economics (`BE202`) | `BE202/106201/23` | Lawrence Omondi Onyango | Year 3 | `ExamGuard@2026` |
| **SPAS** | B.Sc. Actuarial Science (`AS201`) | `AS201/107101/23` | Grace Wambui Macharia | Year 3 | `ExamGuard@2026` |
| **SPAS** | B.Sc. Mathematics & Computer Science (`AS202`) | `AS202/107201/23` | Benson Kinyua Mutembei | Year 3 | `ExamGuard@2026` |
| **SHS** | B.Sc. Public Health (`HS201`) | `HS201/108101/23` | Beatrice Adhiambo Odhiambo | Year 3 | `ExamGuard@2026` |
| **SHS** | B.Sc. Nursing (`HS202`) | `HS202/108201/23` | Zipporah Nyambura Mwangi | Year 3 | `ExamGuard@2026` |
