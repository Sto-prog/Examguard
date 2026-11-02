# ExamGuard Examination Platform

React/Vite student and lecturer portal with a NestJS API, PostgreSQL/Prisma persistence, browser-based proctoring and LiveKit virtual examination rooms.

## Requirements

- Node.js 20 or newer and npm
- Docker Engine with the Docker Compose plugin

## 1. Configure environment files

From the project root:

```bash
cp .env.example .env
cp backend/.env.example backend/.env
```

Set a unique `POSTGRES_PASSWORD` in the root `.env`, then use the same password in `backend/.env`'s `DATABASE_URL`. Set `JWT_SECRET` to a random secret of at least 32 characters and set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `backend/.env`. The seed password must be at least 12 characters.

Set `SEED_INSTITUTION_EMAIL_DOMAIN` in `backend/.env` to the institution email domain (for example, `university.ac.ke`). The seed script stores it on the institution, and student/lecturer registration checks it. Leave it blank if the institution accepts multiple email domains.

## 2. Start PostgreSQL, Redis and LiveKit

```bash
docker compose -f infrastructure/docker-compose.yml up -d
```

LiveKit's development keys in `infrastructure/livekit/livekit.yaml` must match `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in `backend/.env`. Replace the development keys before deployment.

## 3. Initialize the backend

```bash
cd backend
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run prisma:seed
npm run start:dev
```

The API listens at `http://localhost:3000/api`.

## 4. Start the frontend

In another terminal, from the project root:

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

## 5. Initial institution setup

1. Sign in using the administrator email/password configured in `backend/.env`.
2. Create schools, programmes and units in the Admin dashboard.
3. Assign units to each programme and year of study.
4. Students can register against the configured school and programme.
5. Lecturers can request accounts; an administrator must approve them before they can sign in.
6. Create lecturer assignments and examination schedules through the API/database-backed administration workflow before scheduling live exams.

## Useful commands

Backend:

```bash
cd backend
npm run build
npm run prisma:studio
```

Frontend:

```bash
npm run typecheck
npm run build
```

## Important deployment requirements

- Use HTTPS for the web application and secure production secrets/cookies.
- Replace LiveKit's development credentials and configure reachable UDP/TCP media ports or a production LiveKit deployment.
- Configure institution-approved email verification and account approval policies.
- Configure PostgreSQL backups, retention policies and restricted access to examination and proctoring records.
- Browser-side face monitoring is an indicator for invigilator review, not proof of misconduct. Do not automatically fail a student based solely on an AI-generated alert.
- Browser applications cannot reliably prevent operating-system screenshots, detect every external monitor or guarantee that another device is not being used.
- Test concurrent rooms, reconnection, autosave and media bandwidth under realistic load before live examinations.
