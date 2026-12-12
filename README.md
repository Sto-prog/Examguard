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

Set `STUDENT_EMAIL_DOMAIN=student.must.ac.ke` and `STAFF_EMAIL_DOMAIN=must.ac.ke` in `backend/.env`. Student registration is restricted to the student subdomain; lecturer and COD registrations use the staff domain. `SEED_INSTITUTION_EMAIL_DOMAIN` is retained as institution metadata and as a fallback for staff registration when `STAFF_EMAIL_DOMAIN` is not set.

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


## COD and user approval workflow

This update adds a Coordinator of Department (COD) role. New student, lecturer and COD registrations are created with `PENDING` status and require administrator approval. Rejected applications retain a reason that is shown to the applicant when they attempt to sign in.

After applying the update, from `backend/` run:

```bash
npx prisma migrate dev
npx prisma generate
npm run build
```

The administrator uses **Users** to filter Pending, Approved and Rejected accounts and filter by Students, CODs or Lecturers. **Academics** is used to create schools, programmes and units, and map units to programme/year offerings. A COD registers against a school, is approved by the administrator, and can then allocate approved lecturers from that school to the school's existing programme-unit offerings. The COD dashboard also displays programme units, lecturer allocations, lecturers and student class representatives/assistants.

Students now provide their contact number, current academic year and semester at registration. Lecturer registration includes contact number and school affiliation. Existing lecturer profiles created before this update may have no school affiliation; an administrator can assign them to a school from Users → Approved.


## Assessment, verification and LAN configuration update

### Admin access

The public landing page intentionally has no administrator sign-in button. Use the private route `/admin/login` directly. `/admin` redirects to that route. A separate admin subdomain requires DNS and web-server hosting configuration; it is not needed for local development.

### Student email domain and email verification

Student registration is restricted on the backend and frontend to `@student.must.ac.ke`. Staff/COD registration uses `STAFF_EMAIL_DOMAIN` (default `must.ac.ke`). New student, lecturer and COD accounts receive a one-time email verification link that expires after 24 hours. Email verification is separate from administrator approval. Existing users are grandfathered as verified by the migration; the seeded administrator is also marked verified.

ExamGuard uses the Resend email API; the institution does not need to give ExamGuard access to its mail server. Configure these values in `backend/.env`:

```env
STUDENT_EMAIL_DOMAIN=student.must.ac.ke
STAFF_EMAIL_DOMAIN=must.ac.ke
APP_URL=https://examguard.example.org
RESEND_API_KEY=re_your_secret_api_key
EMAIL_FROM="ExamGuard <noreply@your-verified-sending-domain.example>"
```

The sender domain must be one you control and verify with the email provider before real users can receive mail; it does not need to be the MUST mail domain. The recipients still need real, working mailboxes at their `@student.must.ac.ke` or staff addresses. `APP_URL` must be the public HTTPS URL students and staff will open when they click the verification link. Do not commit `.env` or expose the API key in frontend variables. If the provider is not configured, development mode logs a temporary verification URL to the backend console; production signups will remain unverified until delivery is configured.

### Shuffled questions and marking

A random order is generated once per examination attempt and saved in `ExamAttempt.questionOrder`; refreshing an attempt preserves that student's order. Question numbers displayed to a student follow their own order. Correct MCQ options remain server-side and are automatically graded at submission. Written-response questions appear in the lecturer's **Marking centre** and the final total is available after every written question has been marked.

### Profile pictures

Users can upload a JPG, PNG or WebP image (maximum 3 MB) using the profile control in the account header. Files are written to `backend/uploads/profiles` by default and served from `/uploads/`. Back up this directory along with the database. Set `UPLOADS_DIR` to persistent storage in production.

### Dark/light theme

The theme button in the account header toggles the workspace between light and dark mode. The choice is saved in that browser's local storage.

### Live monitoring from other devices on a LAN

For browser camera access on another device, use HTTPS; ordinary HTTP LAN addresses are not secure contexts for `getUserMedia`. The Vite development server can use a trusted local certificate. On Kali, install `mkcert`, then from the project root run:

```bash
mkdir -p certs
mkcert -install
mkcert -key-file certs/examguard-key.pem -cert-file certs/examguard-cert.pem 192.168.0.102 localhost 127.0.0.1
```

Create or update the project-root `.env.local` (replace the IP with the laptop's current LAN address):

```env
VITE_HTTPS_KEY=certs/examguard-key.pem
VITE_HTTPS_CERT=certs/examguard-cert.pem
VITE_LIVEKIT_PROXY_TARGET=ws://127.0.0.1:7880
```

Leave `LIVEKIT_CLIENT_URL` blank in `backend/.env` for the default behaviour: localhost browsers connect directly to `ws://localhost:7880` (avoiding Vite WebSocket proxy shutdown noise), while LAN/HTTPS browsers use the same-origin WebSocket proxy and Vite forwards `/rtc` to LiveKit. Set `LIVEKIT_CLIENT_URL` only when you need to override this routing. Also remove any old `VITE_API_BASE_URL=http://localhost:3000/api` override from root `.env`/`.env.local`; the frontend now uses the same-origin `/api` Vite proxy so other LAN devices reach the laptop backend. Restart Vite after changing its `.env.local`. Open `https://192.168.0.102:5173` on the other device. The device/browser must trust the local mkcert root CA; install the CA certificate from `mkcert -CAROOT` on each test device. Update `infrastructure/livekit/livekit.yaml` → `rtc.node_ip` to the same current LAN IP before restarting the LiveKit container; the sample file currently uses `192.168.0.102`.

LiveKit media still uses its UDP media ports directly. Allow UDP `50000-50100` and TCP `7880-7881` through the laptop firewall/router for LAN testing. HTTPS/WSS protects browser access and signalling, but it does not tunnel the WebRTC media UDP range through Vite.

## Student results, examination control and LAN camera setup

The student workspace includes **My results**. Objective-only papers are scored when submitted; papers containing written responses remain pending until the lecturer finishes marking. The results endpoint only returns the authenticated student's own attempts and withholds unpublished scores.

Lecturers can end an entire examination from its **Live examination monitoring** page. Ending the paper marks active attempts as terminated, closes the exam room, and notifies enrolled students. Saved responses remain available for marking.

### Making ExamGuard available to other devices on the same network

For normal page/API access, the Vite server is bound to `0.0.0.0` and proxies `/api` to the backend. For camera/microphone access on phones and other computers, use HTTPS: browsers require a secure context for `getUserMedia()` (except localhost).

1. Install `mkcert` and its system dependencies (Debian/Kali: `sudo apt install mkcert libnss3-tools`).
2. From the project root run `./scripts/setup-lan-https.sh`. It detects the LAN IPv4 address, creates a local HTTPS certificate, updates `.env.local`, sets the LiveKit advertised `node_ip`, and restarts the LiveKit container.
3. Start the backend with `cd backend && npm run start:dev`.
4. In another terminal, from the project root, run `npm run dev`.
5. Open the printed `https://LAN-IP:5173` URL from the laptop and other devices on the same Wi-Fi. Install/trust the mkcert root CA (`mkcert -CAROOT` shows its folder; copy `rootCA.pem` securely to the other devices and trust it there).
6. If UFW is enabled, allow TCP 5173, TCP 7881, and UDP 50000–50100. Keep devices on a network that permits peer-to-peer traffic; guest Wi-Fi/AP isolation may prevent media packets reaching the host.

The Vite `/rtc` WebSocket proxy handles LiveKit signalling through the same HTTPS origin. LiveKit's ICE media path still requires the configured TCP/UDP media ports; a working WebSocket alone does not prove camera media can flow. Do not expose the development API keys or this self-hosted development setup to the public internet.

## Localhost development and LiveKit

For local browser testing, open ExamGuard at `http://localhost:5173` (not the LAN IP). Keep the backend settings at `LIVEKIT_URL=ws://127.0.0.1:7880` and leave `LIVEKIT_CLIENT_URL` empty. The API then returns a direct `ws://localhost:7880` browser URL, avoiding the Vite `/rtc` WebSocket proxy during local testing.

Start the local infrastructure from the project root:

```bash
docker compose -f infrastructure/docker-compose.yml up -d postgres redis livekit
```

After changing `infrastructure/livekit/livekit.yaml`, recreate the LiveKit container so it reads the new configuration:

```bash
docker compose -f infrastructure/docker-compose.yml up -d --force-recreate livekit
```

The checked-in `rtc.node_ip` is `127.0.0.1` for localhost-only development. When you later test from other devices, change it to the host's current LAN IP and use the HTTPS/LAN proxy setup documented above; do not keep the loopback address for remote devices.

## Lecturer voice and AI proctoring notes

The lecturer's LiveKit room controls can publish a microphone track to selected connected students or to all connected students. Students need to permit microphone/audio playback in their browser; some browsers require a one-time **Enable room audio** click before playing remote audio. This does not automatically enable student microphones.

AI checks run in the student's browser using TensorFlow.js. Face presence and head-pose checks run independently from the slower COCO-SSD phone scan so object detection does not stall head tracking on lower-powered machines. Phone and head-turn alerts are automated signals, not proof of misconduct; lecturers should review the camera and event record before taking action. Detection quality depends on lighting, camera angle, resolution, occlusion and device performance.

The exam screen has best-effort copy/print deterrence, keyboard-shortcut detection, a user-specific watermark, and an overlay when supported screenshot shortcuts are observed. A web page cannot guarantee that OS-level screenshots, screen recording, external cameras, or all device-specific capture paths will produce a black image. Stronger enforcement requires a managed exam device, kiosk mode or a dedicated secure examination browser.
