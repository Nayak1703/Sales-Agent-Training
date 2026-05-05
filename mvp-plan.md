# Motorola Sales Agent Training & Assistance — MVP Plan

> **Goal:** A web platform where Motorola admins onboard sales agents, build AI-assisted training modules (text, video, PDF, PPT, images), test agents with quizzes, and let agents chat with a WhatsApp bot trained on the same knowledge base. Mobile-first, multi-language, scalable.

> **Time budget:** 5 days solo (revised 2026-05-06 from 3 days when we added AI-assisted module generation to MVP scope). Read **Section 0** below for what's in vs. deferred. **Live setup checklist for the operator:** [setup.md](setup.md). **Live progress tracker:** [progress.md](progress.md).

---

## Section 0 — Reality Check & Scope for 5 Days

**Build in 5 days (must-have MVP):**
1. Project skeleton (frontend + backend + DB + vector DB + Redis) running locally with `docker compose up`.
2. Auth — admin login (email + password) and user login (phone + OTP).
3. Admin can add users (with all the fields you listed) and close their accounts.
4. Admin creates a training module by **uploading source data** (PDFs / DOCX / TXT / PPTX / images / instruction text) plus shell metadata (title, photo URL, productName, modelName, category, description).
5. System **ingests sources**: chunk → embed → Qdrant (`motorola_kb` collection) — this is the bot's knowledge base. BullMQ queue so uploads never block the UI.
6. **System auto-generates the module's sections** from the ingested content via `gpt-4o-mini` — each section gets title, body (markdown 200–400 words), and 1–2 quiz questions with answers. Admin reviews, edits any field, regenerates if unhappy, then publishes.
7. **Demo module:** admin creates "Motorola Edge 70 Pro — Nightography" via the UI — uploads the supplied PDF + types one paragraph of instructions → clicks Generate → reviews → publishes.
8. User dashboard: list of assigned modules, section-by-section reader (renders video / image / external link previews / markdown), gated quiz at end of each section, progress tracked, can't skip ahead.
9. WhatsApp bot answers in **two modes**, strictly grounded in the KB:
   - **Product info** — "ye model ke baare mein batao", "battery kitni hai?"
   - **Objection handling** — "client bol raha hai usse ye product pasand nahi aaya", "customer wants discount"
   - If unsure → polite refusal, never hallucinate.
   - Bot replies in the **same language and script** the agent typed in (English / Hinglish / Devanagari Hindi all auto-detected).
10. **UI languages**: English + Hinglish (Devanagari Hindi UI deferred to Phase 2 — bot still replies in Devanagari if used).
11. Motorola-branded theme (placeholder logo until brand asset arrives).
12. **AI reliability layer**: intent routing, retrieval confidence gate, retries with backoff, circuit breaker, idempotent webhook, structured logs, eval set as a deploy gate. Detailed in **Section 4.5**.
13. Deploy: Frontend → Vercel, Backend + Redis → AWS EC2, DB → AWS RDS, Qdrant → Qdrant Cloud.

**Defer to Phase 2 (after MVP):**
- **Section URL ingestion** — admin attaches a YouTube / Drive / web link to a section; in Phase 2 it gets transcribed/scraped and added to the KB. MVP shows the link as a clickable preview card only.
- Voice AI agent in quizzes (speech-to-text + text-to-speech) — leave a clean interface so it slots in later.
- WhatsApp image upload + image Q&A.
- Pure **Devanagari Hindi UI strings** (ship English + Hinglish first).
- More Indian languages (Tamil, Telugu, Marathi, Bengali, Kannada).
- Detailed admin reporting dashboards (MVP ships a simple progress table + "top unanswered questions" panel).
- Reranker (Cohere / bge-reranker) on top of Qdrant retrieval.
- Hero photo upload widget (MVP accepts a pasted URL).
- Auto-update KB when a Source is replaced/edited (MVP requires admin to delete + re-upload).

> **Day-by-day breakdown:** see [progress.md](progress.md) §"Daily Log" and the per-step checklists. Section 4 below was written for the original 3-day plan and stays for reference; the active plan-of-record is progress.md.

---

## Section 1 — Final Tech Stack (and why)

| Layer | Choice | Why |
|---|---|---|
| Frontend | **Next.js 16.2.4 (App Router) + React 19 + TypeScript + Tailwind v4** (CSS-based config via `@theme`) | SSR, fast, mobile-friendly, easy Vercel deploy. shadcn skipped for MVP — building plain Tailwind components. |
| Backend | **Node.js 20 + Express + TypeScript + `tsx watch`** | tsx is the modern ts-node-dev replacement: faster (esbuild), native TS, no extra config. |
| Relational DB | **PostgreSQL 16** | Strong, free, perfect for users/modules/progress. |
| Vector DB | **Qdrant** | Yes — Qdrant is a great fit. Open-source, simple HTTP API, has Qdrant Cloud for free tier. Handles chunking metadata cleanly. |
| ORM | **Prisma** | Type-safe, generates SQL migrations, very beginner-friendly. |
| Auth (admin) | **Email + password (bcrypt) + JWT** | Simple, stateless. |
| Auth (user) | **Phone + OTP** — bcrypt-hashed code in **Redis** (10-min TTL, single-use); SMS dispatch via Twilio Verify (or MSG91) in prod, console-fallback in dev | No row-bloat for ephemeral codes; SMS provider pluggable. |
| File parsing | `pdf-parse`, `mammoth` (docx), `officeparser` (pptx), `tesseract.js` (images OCR) | Free, runs in Node. |
| Embeddings | **OpenAI `text-embedding-3-small`** (1536 dims) | Cheapest good-quality embeddings. Swap later if needed. |
| LLM | **OpenAI `gpt-4o-mini`** for chat / quiz checking / intent classification | Fast, cheap, strong at Hinglish. Single provider keeps things simple. |
| Languages (MVP) | **English + Hinglish** (default English) | Hinglish is how Indian agents actually type on WhatsApp. Latin script = no font/IME pain. Devanagari Hindi → Phase 2. |
| Queue / cache | **Redis 7 + BullMQ** | Background ingestion, rate limit, idempotency, embedding cache. Mandatory for "nothing breaks". |
| WhatsApp | **Meta WhatsApp Cloud API** (free tier) | Official, no third-party fee. |
| Voice (Phase 2) | **Web Speech API** (browser STT/TTS) → upgrade to **Whisper + ElevenLabs** later | Free start, clean upgrade path. |
| Error tracking | **Sentry** (free tier) | One-line install, captures stack traces in prod. |
| File storage | **AWS S3** (prod), local `./uploads` folder (dev) | Standard. |
| Containers | **Docker + docker-compose** for local dev | One command to run everything. |
| Deploy FE | **Vercel** | Push → live. |
| Deploy BE | **Single EC2 t3.small + Docker + Nginx + Certbot** | Faster to ship in 5 days than ECS. Migrate to ECS Fargate in Phase 2 when autoscaling matters. |
| Deploy DB | **AWS RDS Postgres (db.t3.micro)** | Managed, backups included. |
| Deploy Qdrant | **Qdrant Cloud free cluster** | 1 GB free, no devops. |

---

## Section 2 — Folder Structure

```
motorola/
├── backend/                  # Node.js + Express API
│   ├── src/
│   │   ├── config/           # env loading, db client, qdrant client, openai client
│   │   ├── modules/          # feature folders (clean architecture)
│   │   │   ├── auth/
│   │   │   │   ├── auth.controller.ts
│   │   │   │   ├── auth.service.ts
│   │   │   │   ├── auth.routes.ts
│   │   │   │   └── auth.dto.ts
│   │   │   ├── users/
│   │   │   ├── modules/      # training modules
│   │   │   ├── ingestion/    # file → chunks → embeddings
│   │   │   ├── chat/         # RAG chat (web + whatsapp share this)
│   │   │   ├── whatsapp/     # webhook
│   │   │   └── progress/
│   │   ├── middleware/       # auth, error handler, request logger, rate limit
│   │   ├── utils/            # logger, errors, helpers
│   │   ├── prisma/           # schema.prisma, migrations
│   │   ├── app.ts            # express app
│   │   └── server.ts         # http listen
│   ├── evals/                # rag eval JSON + runner script (run before deploy)
│   ├── .env.example
│   ├── Dockerfile
│   ├── package.json
│   └── tsconfig.json
│
├── frontend/                 # Next.js 14 App Router
│   ├── src/
│   │   ├── app/
│   │   │   ├── (public)/login/
│   │   │   ├── (admin)/admin/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── users/
│   │   │   │   └── modules/
│   │   │   ├── (user)/agent/
│   │   │   │   ├── dashboard/
│   │   │   │   └── modules/[id]/
│   │   │   └── api/          # only for proxy if needed
│   │   ├── components/
│   │   │   ├── ui/           # shadcn components
│   │   │   ├── layout/
│   │   │   └── feature/      # feature-specific
│   │   ├── lib/              # api client, auth helpers, i18n
│   │   ├── hooks/
│   │   ├── styles/
│   │   └── types/
│   ├── public/
│   ├── .env.local.example
│   ├── Dockerfile
│   ├── package.json
│   └── next.config.js
│
├── docker-compose.yml        # postgres + qdrant + redis + backend + frontend
├── README.md
└── mvp-plan.md               # this file
```

---

## Section 3 — Database Schema (Postgres via Prisma)

```prisma
// backend/src/prisma/schema.prisma

model Admin {
  id           String   @id @default(uuid())
  email        String   @unique
  passwordHash String
  name         String
  createdAt    DateTime @default(now())
}

model User {
  id            String   @id @default(uuid())
  email         String   @unique
  name          String
  phone         String   @unique
  city          String
  state         String
  pincode       String
  storeId       String
  storePincode  String
  language      String   @default("en")    // "en" | "hinglish" (Devanagari Hindi → Phase 2)
  status        UserStatus @default(ACTIVE) // ACTIVE | CLOSED
  whatsappOptIn Boolean  @default(false)
  createdAt     DateTime @default(now())
  progress      Progress[]
}

enum UserStatus { ACTIVE  CLOSED }

// OTPs intentionally NOT modelled here. They live in Redis with a 10-minute
// TTL (key: `otp:<phone>`, value: bcrypt hash) — see backend/src/utils/otp.ts.
// A Postgres row per ephemeral code would only grow forever with dead data.

model TrainingModule {
  id          String    @id @default(uuid())
  title       String              // free-form module name e.g. "Edge 70 Pro Nightography"
  productName String              // e.g. "Motorola Edge 70 Pro"
  modelName   String              // e.g. "Edge 70 Pro"
  category    String              // e.g. "Smartphone", "Camera Feature", "Pricing"
  description String
  isPublished Boolean   @default(false)
  createdAt   DateTime  @default(now())
  sections    Section[]
  sources     Source[]  // uploaded files / links per module
  @@index([productName])
  @@index([modelName])
}

model Section {
  id          String   @id @default(uuid())
  moduleId    String
  module      TrainingModule @relation(fields: [moduleId], references: [id], onDelete: Cascade)
  order       Int
  title       String
  body        String   // admin-typed instruction text (markdown)
  videoUrl    String?
  imageUrl    String?
  externalLinks Json?  // [{label, url}]
  questions   Question[]
}

model Question {
  id        String @id @default(uuid())
  sectionId String
  section   Section @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  text      String
  type      String  // "mcq" | "open"
  options   Json?   // for mcq
  answer    String  // expected answer / correct option
}

model Source {
  id         String @id @default(uuid())
  moduleId   String
  module     TrainingModule @relation(fields: [moduleId], references: [id], onDelete: Cascade)
  kind       String  // "pdf" | "docx" | "pptx" | "txt" | "image" | "link" | "text"
  url        String? // S3 url if file
  rawText    String? // for "text" kind
  status     String  @default("pending") // pending | processed | failed
  qdrantIds  Json?   // ids of vectors created
  createdAt  DateTime @default(now())
}

model Progress {
  id           String  @id @default(uuid())
  userId       String
  user         User    @relation(fields: [userId], references: [id])
  moduleId     String
  sectionId    String
  status       String  // "in_progress" | "passed" | "failed"
  score        Int?
  attempts     Int     @default(0)
  lastAttempt  DateTime @default(now())
  @@unique([userId, sectionId])
}

model ChatMessage {
  id            String   @id @default(uuid())
  userId        String?
  channel       String   // "web" | "whatsapp"
  role          String   // "user" | "assistant"
  text          String
  // observability fields — populated for assistant messages
  intent        String?  // "product_info" | "objection_handling" | "smalltalk" | "unknown"
  language      String?  // "en" | "hinglish"
  retrievalMax  Float?   // top cosine score from Qdrant
  refused       Boolean  @default(false)
  latencyMs     Int?
  tokensIn      Int?
  tokensOut     Int?
  createdAt     DateTime @default(now())
  @@index([userId, createdAt])
}

// idempotency log for WhatsApp webhook (also mirrored in Redis with TTL)
model WebhookEvent {
  id         String   @id            // provider message id, e.g. wamid.xxx
  provider   String                  // "whatsapp"
  receivedAt DateTime @default(now())
}

// canonical Q&A regression set — run before every deploy
model RagEval {
  id           String  @id @default(uuid())
  question     String
  expectedHits Json    // ["mAh", "Nightography", ...] — substrings that MUST appear
  intent       String  // expected intent
  language     String  // "en" | "hinglish"
  notes        String?
}
```

---

## Section 4 — Day-by-Day, Hour-by-Hour Plan

> ⚠️ **Reference only.** This section was authored for the original 3-day plan. Scope was expanded to 5 days on 2026-05-06 (auto-generated sections + a more deliberate frontend wizard). For the live breakdown, see [progress.md](progress.md). The architectural decisions below (deps, stack, AI pipeline) are still correct.

### **DAY 1 — Foundations + Admin + Ingestion**

#### 🕘 Hour 0–1 · Project bootstrap
1. Create root `docker-compose.yml` with services: `postgres`, `qdrant`, `redis`, `backend`, `frontend`. Pin versions: `postgres:16-alpine`, `qdrant/qdrant:v1.11.0`, `redis:7-alpine`.
2. Inside `backend/`:
   - `npm init -y`, install runtime deps:
     ```
     express cors helmet zod jsonwebtoken bcrypt
     @prisma/client multer dotenv axios
     pino pino-http pino-pretty
     openai @qdrant/js-client-rest
     bullmq ioredis rate-limiter-flexible opossum
     pdf-parse mammoth officeparser tesseract.js cheerio
     @sentry/node uuid
     ```
   - Dev deps:
     ```
     typescript tsx prisma vitest supertest
     @types/express @types/cors @types/jsonwebtoken @types/bcryptjs
     @types/multer @types/node @types/uuid @types/cookie-parser @types/opossum
     eslint prettier
     ```
   - `npx tsc --init`, set `outDir: dist`, `rootDir: src`, `strict: true`, `esModuleInterop: true`.
   - Create `src/server.ts`, `src/app.ts` with middleware (helmet, cors, json, pino-http, error handler).
   - Wire Sentry early: `Sentry.init({ dsn: env.SENTRY_DSN })` before any other middleware.
3. Inside `frontend/`:
   - `npx create-next-app@latest frontend --typescript --tailwind --app --src-dir --eslint`
   - Install shadcn: `npx shadcn@latest init`, then `npx shadcn@latest add button input form label card toast dialog dropdown-menu table tabs progress`.
4. Commit. ✅ Goal: `docker compose up` starts Postgres + Qdrant + Redis + backend + frontend successfully. Verify all 5 are healthy via `docker compose ps`.

#### 🕙 Hour 1–2 · Theme + layout
1. Define Motorola palette in `tailwind.config.ts`:
   - `motoBlue: "#0B5ED7"` (placeholder — adjust to brand guideline)
   - `motoBlack: "#0A0A0A"`, `motoGray: "#F4F4F5"`, `motoBatwing: "#E1140A"`
2. Add Inter font (Google Fonts) via `next/font`.
3. Build a base layout: top nav with placeholder logo (`/public/logo-placeholder.svg`), sidebar for admin, mobile bottom-nav for user.
4. Add language switcher component (dropdown: **English / Hinglish**). Devanagari Hindi is Phase 2 — do not add a हिन्दी option yet.

#### 🕚 Hour 2–4 · Auth (admin email/password + user phone OTP)
1. Prisma: `npx prisma init`, paste schema, `npx prisma migrate dev --name init`.
2. Seed one admin: `prisma/seed.ts` → `npx prisma db seed`.
3. Backend `auth` module:
   - `POST /api/auth/admin/login` → verify bcrypt → return JWT (24h) with `role: "admin"`.
   - `POST /api/auth/user/request-otp` → generate 6-digit code, hash with bcrypt, store in `OtpCode`, send via Twilio Verify (or log to console in dev).
   - `POST /api/auth/user/verify-otp` → check code, mark used, return JWT with `role: "user"`.
   - Middleware `requireAuth(role?)` reads `Authorization: Bearer <jwt>`.
4. Frontend pages:
   - `/login` (tabs: Admin / Sales Agent).
   - Admin tab: email + password.
   - Agent tab: phone → "Send OTP" → 6-digit input → "Verify".
   - Store JWT in **httpOnly cookie** via Next route handler (safer than localStorage).
5. Smoke test both flows.

#### 🕛 Hour 4–6 · Admin user management
1. `GET /api/admin/users` (paginated), `POST /api/admin/users` (validates phone uniqueness, sends verification OTP to confirm phone), `PATCH /api/admin/users/:id/close` (sets status=CLOSED).
2. Frontend `/admin/users`: data table (shadcn) with search, "Add user" dialog with all fields you listed, "Close account" action.
3. Closed users: backend rejects login + chat endpoints with `403 ACCOUNT_CLOSED`.

#### 🕝 Hour 6–9 · Training module CRUD + file upload
1. Backend `modules` routes:
   - `POST /api/admin/modules` — create module. Body: `{ title, productName, modelName, category, description }`. *All required.*
   - `POST /api/admin/modules/:id/sections` — add a section (title, body markdown, videoUrl, imageUrl, externalLinks `[{label,url}]`). The links are what the agent sees and clicks during training.
   - `POST /api/admin/modules/:id/sources` — multipart upload (multer). Save file to `./uploads` (dev) or S3 (prod). Insert `Source` row with `status=pending` and **enqueue ingestion job** on BullMQ (`ingestion` queue). See Section 4.5.
   - `POST /api/admin/sections/:id/questions` — add quiz question.
   - `POST /api/admin/modules/:id/publish` — flips `isPublished=true`.
2. Frontend `/admin/modules`:
   - List + "Create module" button. The form asks for **Title, Product name, Model name, Category** up front (these flow into Qdrant chunk metadata so retrieval can filter by product/model later).
   - Module editor: tabs for **Sources** (upload files / paste text / add link), **Sections** (drag-order list, edit body in a markdown textarea, paste video/PPT/PDF/image links the agent will see), **Quiz** (per section, add MCQ or open question), **Publish**.
3. Use TanStack Query for client data fetching, `react-hook-form + zod` for forms.
4. **Demo module is created by the admin via the UI** (not seeded by a script). This proves the real upload flow works end-to-end:
   - Admin signs in → "Create module" → fills `Title: "Edge 70 Pro — Nightography"`, `productName: "Motorola Edge 70 Pro"`, `modelName: "Edge 70 Pro"`, `category: "Smartphone Camera"`.
   - Uploads `Motorola Edge70 Pro_Nightography content.pdf` (kept on local disk, NOT committed to git).
   - Adds 3 sections (Introduction, Camera Features, Selling Points) with placeholder bodies. 1–2 quiz questions per section.
   - Publishes.
   - The PDF is the source of truth for the bot's KB on Day 2.

#### 🕔 Hour 9–12 · Ingestion pipeline (the AI brain)
This is the most important piece. It runs on **BullMQ from the start** — not `setImmediate` — because we already need crash-safety.

1. Create `backend/src/modules/ingestion/`:
   - `extractor.ts` — given a `Source`, returns plain text:
     - `pdf` → `pdf-parse`
     - `docx` → `mammoth`
     - `pptx` → `officeparser`
     - `txt` → `fs.readFile`
     - `image` → `tesseract.js` (English traineddata only in MVP — Hindi OCR is Phase 2)
     - `link` → `axios` + `cheerio` to fetch + strip HTML
     - `text` → use `rawText` directly
   - `chunker.ts` — splits text into ~800-token chunks with 100-token overlap. Section-aware (split on `\n\n`, then pack).
   - `embedder.ts` — calls OpenAI embeddings in batches of 96. Wraps each call in retry + Redis cache (`emb:{sha256}` TTL 24h).
   - `vectorStore.ts` — wraps Qdrant client. Collection `motorola_kb`, vector size 1536, distance `Cosine`. Each point payload: `{ moduleId, productName, modelName, category, sourceId, sectionId?, chunkIndex, text, sourceTitle }`. The `productName`/`modelName`/`category` fields enable per-product filtering at retrieval time.
   - `ingest.service.ts` — orchestrator: `processSource(sourceId)` → extract → chunk → embed → upsert → set `status=processed`, save `qdrantIds`.
   - `ingest.worker.ts` — BullMQ worker, concurrency 2, exponential backoff `{ attempts: 3, backoff: { type: "exponential", delay: 2000 } }`. Failed jobs go to a `failed-ingest` list for manual review.
2. Trigger: after upload, `ingestionQueue.add("process", { sourceId })`. Worker picks it up.
3. Admin UI shows source status badge: Pending / Processing / Done / Failed (poll every 3s, or use SSE if there's time).
4. **Test gate**: Upload the Edge 70 Pro Nightography PDF → see ~30–50 chunks appear in Qdrant under collection `motorola_kb` (check at `http://localhost:6333/dashboard`).

#### 🕕 Hour 12–14 · Wrap Day 1
- Write README quick-start: `docker compose up` → `npm run prisma:migrate` → `npm run seed` → `npm run seed:edge70` → `npm run eval`.
- Pre-create AWS RDS Postgres instance (10–15 min provisioning) so Day 2 deploy is unblocked.
- Verify the WhatsApp "Ping me" template submission status.
- Commit. Push to GitHub.
- ✅ **End-of-Day-1 demo gate (all must pass):**
  1. `docker compose ps` — postgres, qdrant, redis, backend, frontend all healthy.
  2. Admin logs in, creates the **Edge 70 Pro — Nightography** module via the UI (Title, productName, modelName, category).
  3. Admin uploads `Motorola Edge70 Pro_Nightography content.pdf` → status moves pending → processed.
  4. ~30–50 chunks visible in the Qdrant dashboard at `localhost:6333/dashboard`.
  5. Admin adds 3 sections + at least 1 quiz question per section, publishes.
  6. If any of these fail, fix before Day 2 — chat layer is built on top of this.

---

### **DAY 2 — User experience + Chat + WhatsApp + Deploy**

#### 🕘 Hour 0–2 · User dashboard + module reader
1. `GET /api/user/me/modules` — returns published modules + per-section progress for current user.
2. `GET /api/user/modules/:id` — module with sections in order; sections after a failed/locked one are gated.
3. Frontend `/agent/dashboard`: card list of modules with progress bar.
4. `/agent/modules/[id]`: section-by-section reader. Renders body (markdown), embeds video (YouTube iframe), shows image. "Continue to quiz" button at bottom.

#### 🕙 Hour 2–4 · Quizzes + progress
1. `POST /api/user/sections/:id/attempt` body: `{ answers: [{questionId, answer}] }`.
   - For MCQ: exact match.
   - For open question: call `gpt-4o-mini` with prompt *"Is this answer correct given expected answer X? Reply JSON {correct: bool, feedback: string}"*.
   - Save `Progress` row, return result.
2. Frontend quiz UI: one question at a time, show correct/incorrect, unlock next section on pass.
3. Progress bar updates live.

#### 🕚 Hour 4–6 · RAG chat endpoint (used by WhatsApp, admin debug, future voice)
**Build the full pipeline described in Section 4.5** — do not cut corners here, this is the brain.

1. `POST /api/chat/internal` body: `{ message, channel, userId, conversationId? }`. Internal-only; not exposed to public.
2. The endpoint runs the 11-step pipeline from Section 4.5.1:
   query rewrite → intent classification → retrieve from Qdrant → confidence gate → intent-specific prompt → LLM call → self-check → log → respond.
3. Two intent prompts live in `backend/src/modules/chat/prompts/` as TypeScript constants with a `version` string. Each prompt call logs `promptVersion` so we can diff regressions.
4. **No chat UI on the website** per spec — this endpoint is consumed by:
   - Admin debug page at `/admin/chat-test` (a small textarea + reply box for QA — needed to test the bot before going live).
   - WhatsApp webhook (next step).
5. **Run the eval set before moving on:** `npm run eval` must pass against the seeded Edge 70 Pro module. If it doesn't, fix retrieval / prompts before continuing.

#### 🕛 Hour 6–9 · WhatsApp bot
1. Set up a Meta WhatsApp Cloud API test number (free). Get phone number ID + permanent token + verify token.
2. Backend `POST /api/whatsapp/webhook`:
   - Verify Meta challenge on `GET` using `WHATSAPP_VERIFY_TOKEN`.
   - On `POST`:
     - **Idempotency first:** check `messages[0].id` against Redis (`SETNX wa:msg:{id} 1 EX 86400`). If already seen, return `200` and stop. Meta retries aggressively.
     - Look up `User` by phone → if not found or `status=CLOSED`, reply *"This number is not authorised"* and return.
     - Enqueue to BullMQ `chat` queue with `{ userId, text, waMessageId }`. Return `200` immediately (Meta's timeout is short).
   - Worker calls the internal RAG pipeline (Section 4.5.1) → sends reply via `https://graph.facebook.com/v20.0/{phoneId}/messages` with retry (3 attempts, exp backoff).
   - Image messages: out of scope for MVP — reply with *"I can answer text questions only right now. Image support coming soon."*
3. "Ping me" button on user dashboard:
   - `POST /api/user/whatsapp/ping` → backend sends a Meta-approved template message *("Hi {name}, your Motorola assistant is here. Reply with any question.")* and flips `whatsappOptIn=true`. Note: free-form messages can only be sent within the 24-hour customer-service window after the user's last reply, hence the template for the first ping.
4. Test end-to-end with your own number using the seeded Edge 70 Pro module:
   - Q: *"ye Edge 70 Pro mein Nightography kya hai?"* → expect a Hinglish answer with key features.
   - Q: *"client bol raha hai camera Samsung jaisa nahi hai"* → expect a 2–3 line objection-handling reply.
   - Q: *"What is the price of iPhone?"* → expect the refusal template (out of KB).

#### 🕝 Hour 9–10 · Multi-language polish (English + Hinglish)
1. Frontend i18n: use `next-intl`. Provide `en.json` and `hinglish.json` (Hinglish UI strings, not Devanagari). Language stored on `User.language` as `"en"` or `"hinglish"`.
2. Backend chat: language is **detected automatically per message** (not just stored on user) — Section 4.5.2. The LLM replies in the same language and script the user wrote in. The stored `User.language` is only the UI default.
3. Refusal templates in both languages live in `backend/src/modules/chat/refusals.ts`.
4. Default everywhere is English. Devanagari Hindi is Phase 2.

#### 🕞 Hour 10–11 · Mobile responsiveness pass
1. Test all pages at 375px width. Fix overflow, tap targets ≥44px, sticky bottom nav for users.
2. Verify large buttons, big fonts (sales agents on the ground often have older phones).

#### 🕟 Hour 11–13 · Deployment

**Frontend → Vercel**
1. Push `frontend/` to GitHub.
2. Import in Vercel, set env: `NEXT_PUBLIC_API_URL=https://api.<yourdomain>`.
3. Deploy.

**Backend → AWS EC2 (fastest path)**
1. Launch `t3.small` Ubuntu 22.04, open ports 22, 80, 443.
2. SSH in, install Docker + Docker Compose + Nginx + Certbot.
3. Clone repo, `docker compose -f docker-compose.prod.yml up -d` (only `backend` service; DB is RDS, Qdrant is cloud).
4. Nginx reverse-proxy `api.<yourdomain>` → `localhost:4000`.
5. `certbot --nginx` for HTTPS.

**Postgres → AWS RDS**
1. Create `db.t3.micro` Postgres 16, `Publicly accessible: No`, in same VPC as EC2.
2. Security group: allow 5432 from EC2 SG only.
3. `npx prisma migrate deploy` from EC2 once.

**Qdrant → Qdrant Cloud**
1. Sign up, create free cluster, get URL + API key.
2. Set `QDRANT_URL` + `QDRANT_API_KEY` in backend `.env` on EC2.

**File storage → S3**
1. Create bucket `motorola-uploads`, block public access ON.
2. Backend uses pre-signed URLs for client downloads.

**Domain & DNS**
- Point `app.<yourdomain>` → Vercel (CNAME).
- Point `api.<yourdomain>` → EC2 Elastic IP (A record).

#### 🕔 Hour 13–14 · Final QA + handover
1. Smoke test on real phone:
   - Admin login → create module → upload PDF → publish.
   - Add user (your own phone).
   - User OTP login → open module → finish quiz → click Ping me → chat in WhatsApp in English → ask the same question in Hinglish → verify both reply correctly → ask out-of-KB question → verify refusal template fires.
2. Update README with prod URLs, env var list, and Phase 2 backlog (voice, image Q&A, Devanagari Hindi, more Indian languages, reranker + hybrid search, ECS migration).
3. Record a 3-minute Loom for the manager.

---

## Section 4.5 — AI Architecture for Reliability ("nothing breaks")

The WhatsApp bot must answer **product questions** AND **client-objection-handling questions**, strictly from the Motorola knowledge base, in English or Hinglish, without hallucinating, while staying up under load. This section is the spec for that.

### 4.5.1 Pipeline (every incoming message)

```
WhatsApp webhook
  │  ├─ idempotency check (Redis SETNX on wa:msg:{id}) — duplicates dropped
  │  ├─ rate limit check (20 msgs/user/min)
  │  └─ enqueue to BullMQ "chat" queue, return 200 within ~50ms
  ▼
Chat worker (concurrency 4)
  1. Load conversation history — last 6 turns from ChatMessage for this user
  2. Detect language + script  → "en" | "hinglish"
  3. Rewrite query              → standalone question using history
  4. Classify intent            → product_info | objection_handling | smalltalk | unknown
  5. Retrieve from Qdrant       → top-k=8, optional filter by productName/modelName
  6. Confidence gate            → max score < 0.45 OR < 3 chunks above 0.35 → REFUSE (skip LLM)
  7. Build prompt by intent     → different system prompts per intent
  8. Call LLM                   → gpt-4o-mini, temp 0.2, max_tokens 400
  9. Self-check                 → "answer uses ONLY the context? yes/no" → if no, REFUSE
 10. Send via WhatsApp          → 3 retries, exp backoff
 11. Log structured event       → requestId, intent, lang, retrievalMax, latency, tokens
```

### 4.5.2 Language detection

A 50ms LLM call (or a regex heuristic first) returns `{ language: "en" | "hinglish" }`. Cheap because it runs on a short string. Cached in Redis by message hash for 1h. The detected language drives the reply language — we do **not** translate; the LLM is told to reply in that language directly.

### 4.5.3 Intent classification (the heart of the bot)

One JSON-mode LLM call returns `{intent, language, productHint?}`. Intents:

| Intent | Trigger examples | Prompt style |
|---|---|---|
| `product_info` | "ye model ke baare mein batao", "battery kitni hai?", "tell me about Edge 70 Pro", "specs", "camera features" | Factual. 3–5 bullet points. Cite source labels. |
| `objection_handling` | "client bol raha hai usse pasand nahi aaya", "customer says it's expensive", "compare with Samsung S24", "wo discount maang raha hai" | Coaching. 2–3 short lines the agent can speak directly. Same language/script as the agent. Uses KB facts as ammunition. |
| `smalltalk` | "hi", "thanks", "good morning" | One-line friendly reply. No retrieval. |
| `unknown` | Off-topic ("What is the price of iPhone?", "weather?") | Refuse. |

`productHint` lets retrieval filter by `productName`/`modelName` in Qdrant, which dramatically improves precision when many products are loaded.

### 4.5.4 Strict KB grounding (no hallucinations)

System prompt rules:
- "Use ONLY the provided context."
- "If the context does not contain the answer, reply with the refusal template."
- Each context chunk is wrapped: `[chunk-{i} | source: {sourceTitle}] {text}`.
- Refusal templates (canned, never LLM-generated):
  - **English:** *"Sorry, I don't have that information yet. Please check your training material or ask your supervisor."*
  - **Hinglish:** *"Sorry, mere paas iske baare mein info nahi hai abhi. Apne training material check kariye ya supervisor se poochiye."*

Confidence gate (start values, tune from logs):
- Top cosine score must be ≥ `0.45`
- At least `3` chunks must be ≥ `0.35`
- If either fails → return refusal template directly. **Don't call the LLM.** Saves cost and removes hallucination risk.

### 4.5.5 Prompt structure (objection handling)

```
You are a senior Motorola sales coach helping a sales agent on the floor.
The agent will describe what their customer said. Reply with 2–3 short
ready-to-speak lines the agent can say, in the SAME language and script
the agent used (English or Hinglish — never Devanagari).

Use ONLY the facts in the context to support your reply. If the context
does not cover the situation, output the refusal template exactly.

Keep replies under 60 words. No bullet points — natural spoken sentences.

Context:
{retrieved chunks}

Agent's situation:
{user message}
```

Product-info prompt is similar but encourages bullet points and direct facts.

### 4.5.6 Conversation memory

Last 6 turns from `ChatMessage` are used **only for query rewriting** (turning *"aur uski battery?"* into *"What is the battery of Motorola Edge 70 Pro?"* given prior context). Final prompt does not stuff full history — keeps token cost predictable.

### 4.5.7 Resilience

- **Timeouts:** OpenAI 20s, Qdrant 5s, WhatsApp send 10s.
- **Retries:** exponential backoff (300ms, 900ms, 2.7s) on 5xx and timeouts. 3 attempts.
- **Circuit breaker** (`opossum`): if 5 consecutive OpenAI failures in 60s → open for 30s; during open, return refusal template without calling.
- **Idempotent webhook:** dedupe by Meta's `messages[0].id` for 24h in Redis.
- **Rate limit:** 20 chat messages per user per minute via `rate-limiter-flexible` on Redis.
- **Queues:** BullMQ `chat` (concurrency 4) and `ingestion` (concurrency 2). Failed jobs → dead-letter list.
- **Health checks:** `GET /health` pings Postgres + Qdrant + Redis. Return non-200 if any fail. EC2 ALB / monitoring uses this.
- **Graceful shutdown:** drain queues on `SIGTERM` (BullMQ `worker.close()`).

### 4.5.8 Observability

- Structured logs via `pino-http` with `requestId`, `userId`, `intent`, `language`, `retrievalMax`, `tokensIn`, `tokensOut`, `latencyMs`, `refused`.
- PII masking: phone numbers → `+91XXXXXX1234` in logs.
- Sentry for stack traces.
- `/admin/metrics` (admin-only) shows: messages today, P95 latency, refusal rate, **top 20 questions that triggered refusals** — this directly tells admin where the KB has gaps.

### 4.5.9 Eval set (CI gate)

`backend/src/modules/chat/evals/edge70-nightography.json` — small golden set:

```json
[
  {"q": "What is Nightography on Edge 70 Pro?", "must_include": ["low light"], "intent": "product_info", "language": "en"},
  {"q": "Edge 70 Pro ki battery kitni hai?", "must_include": ["mAh"], "intent": "product_info", "language": "hinglish"},
  {"q": "Client bol raha hai camera Samsung jaisa nahi hai", "must_include": ["Nightography"], "intent": "objection_handling", "language": "hinglish"},
  {"q": "Customer says it is too expensive", "must_include": [], "intent": "objection_handling", "language": "en"},
  {"q": "Hi", "must_include": [], "intent": "smalltalk", "language": "en"},
  {"q": "What is the price of iPhone 15?", "must_include": [], "intent": "unknown", "language": "en"}
]
```

`npm run eval` runs this against the live worker. Pass criteria: 100% intent match, ≥80% `must_include` match, 0 refusals on `product_info` items. **Block deploy if eval fails.** Add to GitHub Actions on Day 2.

### 4.5.10 Caching

- **Embedding cache:** `redis SET emb:{sha256(text)} {vector} EX 86400`. Cuts embedding cost ~50% on repeat queries.
- **No answer cache** in MVP — KB updates would silently serve stale answers. Revisit when content stabilizes.

### 4.5.11 Failure-mode → user-visible behaviour

| Failure | What user sees on WhatsApp |
|---|---|
| Qdrant down | Refusal template + *"Service is recovering, please try again in a minute."* |
| OpenAI down | Refusal template (job retried in queue; bot may reply later if it succeeds) |
| Webhook duplicate | Silently dropped (200 OK, no reply) |
| Account closed | *"This number is not authorised. Please contact your admin."* |
| Rate limited | *"You're sending messages too quickly. Please wait a minute."* |
| Out-of-KB question | Refusal template |
| Confidence too low | Refusal template (skips LLM) |

### 4.5.12 What this buys us

- **Hallucinations near zero** — confidence gate + self-check + refusal template stop the bot from inventing facts.
- **Cost predictable** — `gpt-4o-mini` only, max_tokens capped, embedding cache, refusals skip LLM.
- **Stays up** — retries, circuit breaker, queues, idempotency, health checks.
- **Observable** — every reply has logs you can grep; refusal-rate dashboard tells you where to add KB content.
- **Improvable without code changes** — admin uploads more sources, retrieval improves, prompts versioned in code.

---

## Section 5 — Coding Conventions (must follow)

- **TypeScript strict** in both packages. No `any` unless commented why.
- **Zod** for every request body and `.env` parsing.
- **Single error class** `AppError(code, message, status)`; one express error middleware translates it to JSON `{ code, message }`.
- **Logger:** `pino` with request id (use `pino-http`).
- **Module structure (backend):** `routes → controller → service → repository (prisma)`. Controllers never touch Prisma directly.
- **Frontend:** server components by default, client components only when needed (forms, dialogs). Fetch via TanStack Query.
- **CORS + auth across origins (Vercel ↔ EC2):**
  - Backend `cors({ origin: env.FRONTEND_ORIGIN, credentials: true })`. `FRONTEND_ORIGIN` is `http://localhost:3000` in dev and `https://app.<yourdomain>` in prod.
  - Auth cookie set with `httpOnly: true, secure: true, sameSite: "none", domain: ".<yourdomain>"` in prod (sameSite=none REQUIRES secure). Dev: `sameSite: "lax", secure: false`.
  - Frontend fetches with `credentials: "include"` on every API call (wrap in a single `apiClient` so you can't forget).
  - **Test cross-origin auth on Day 2 morning before deploy** — staging/prod is the first place sameSite breaks; don't discover it during the demo.
- **Comments:** explain *why*, not *what*. Add JSDoc on every exported service function.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:`).
- **`.env.example`** committed; real `.env` ignored.

---

## Section 6 — Environment Variables (single source of truth)

**`backend/.env.example`**
```
NODE_ENV=development
PORT=4000
FRONTEND_ORIGIN=http://localhost:3000
COOKIE_DOMAIN=
DATABASE_URL=postgresql://moto:moto@postgres:5432/moto
JWT_SECRET=change-me
JWT_EXPIRES_IN=24h
OPENAI_API_KEY=
QDRANT_URL=http://qdrant:6333
QDRANT_API_KEY=
QDRANT_COLLECTION=motorola_kb
REDIS_URL=redis://redis:6379
SENTRY_DSN=
LOG_LEVEL=info
RATE_LIMIT_PER_MINUTE=20
RETRIEVAL_MIN_TOP_SCORE=0.45
RETRIEVAL_MIN_CHUNKS=3
RETRIEVAL_CHUNK_THRESHOLD=0.35
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_VERIFY_SID=
WHATSAPP_PHONE_ID=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=change-me
S3_BUCKET=
S3_REGION=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
UPLOAD_DIR=./uploads
ADMIN_SEED_EMAIL=admin@motorola.test
ADMIN_SEED_PASSWORD=ChangeMe!123
```

**`frontend/.env.local.example`**
```
NEXT_PUBLIC_API_URL=http://localhost:4000
```

---

## Section 7 — Local Run (the "no extra config" promise)

```bash
# 1. clone
git clone <repo> && cd motorola

# 2. copy envs
cp backend/.env.example backend/.env
cp frontend/.env.local.example frontend/.env.local
# (paste OpenAI key in backend/.env)

# 3. start everything
docker compose up -d

# 4. run migrations + seed the admin user (first time only)
docker compose exec backend npx prisma migrate deploy
docker compose exec backend npm run seed

# 5. open the admin UI and manually create the first module
#    - sign in as admin (creds from .env / seed output)
#    - create "Edge 70 Pro — Nightography" module, upload the PDF, add sections + quiz, publish
#    - then run the eval set to verify the chat brain works:
docker compose exec backend npm run eval

# 6. open
# http://localhost:3000  (frontend)
# http://localhost:4000/health (backend)
# http://localhost:6333/dashboard (qdrant)
# redis-cli -h localhost ping  (should reply PONG)
```

That's it. No global installs needed beyond Docker.

---

## Section 8 — Risk Register

| Risk | Mitigation |
|---|---|
| OpenAI rate limits during demo | Cache embeddings; retry with backoff; circuit breaker (Section 4.5.7). |
| WhatsApp Cloud API approval delay | Use Meta's free test number first; submit business verification in parallel. |
| **WhatsApp template approval is 24–48h** | **Submit the "Ping me" template on Day 1 morning, hour 0.** Cannot send template messages without approval. If it slips, fall back to "user must message bot first" (no Ping button). |
| OTP costs balloon | Rate-limit `request-otp` by phone (1/min, 5/hour). |
| Cross-origin cookie auth breaks on prod | Test sameSite=none + credentials:include on Day 2 morning before deploy, not during the demo. |
| PPTX parsing flaky | Fall back to "convert via LibreOffice headless" (we'll add only if needed). |
| AWS provisioning eats Day 2 afternoon | RDS first-time create is 10–15 min; pre-create the DB on Day 1 evening so Day 2 deploy is just code + DNS. |
| 2-day timeline slips (28 hrs of work) | Cut voice + image Q&A first, then admin reports. Already noted in Section 0. Decide solo-3-days vs pair-2-days with manager on Day 1 morning. |

---

## Section 9 — Phase 2 Backlog (write into GitHub Issues at end of Day 2)

1. Voice agent: browser STT (Web Speech API) → backend → LLM → TTS (ElevenLabs streaming).
2. WhatsApp image Q&A using GPT-4o vision (download media → describe → join with KB).
3. **Pure Devanagari Hindi** UI + chat (~3 prompt-line change + a `script: "deva"` flag).
4. More Indian languages: Tamil, Telugu, Marathi, Bengali, Kannada.
5. **Reranker** on top of Qdrant retrieval (Cohere Rerank or `bge-reranker-base`) for better precision.
6. **Hybrid search** — combine BM25 (Postgres `tsvector`) with dense retrieval, then rerank.
7. Admin reports: per-user heatmap, time-on-section, quiz failure analytics, **content-gap report** built from refusal-rate logs.
8. Move EC2 → ECS Fargate with autoscaling.
9. SSO for admins (Google Workspace).
10. Audit log table for admin actions.
11. Soft-delete + GDPR-style data export.
12. A/B test prompt versions using `promptVersion` field on `ChatMessage`.

---

## Section 10 — Definition of Done (MVP)

- [ ] `docker compose up` starts everything (postgres + qdrant + redis + backend + frontend); new dev productive in <15 minutes.
- [ ] Admin can create a module with title/productName/modelName/category, upload mixed file types, add sections with video/PPT/PDF/image links, add quizzes, publish.
- [ ] Files are chunked, embedded with product/model metadata, queryable in Qdrant.
- [ ] **Edge 70 Pro Nightography module is seeded and fully completable** by a test user.
- [ ] User logs in via OTP, sees the module, reads each section (video + PPT + image links render correctly), passes the quiz, progress saved.
- [ ] User clicks "Ping me" → WhatsApp template arrives → user asks question → bot answers from knowledge base.
- [ ] WhatsApp bot answers correctly to **both intents** on the seed module:
    - Product info: *"Edge 70 Pro mein Nightography kya hai?"* → factual reply.
    - Objection handling: *"Client bol raha hai camera Samsung jaisa nahi hai"* → 2–3 line speakable reply.
    - Out-of-KB: *"What is the price of iPhone?"* → refusal template, not a hallucination.
- [ ] English + Hinglish both work, language auto-detected per message.
- [ ] Closing a user account blocks login and WhatsApp replies (returns "not authorised").
- [ ] Mobile layout verified at 375px and 414px.
- [ ] **Eval set passes** (`npm run eval`) — wired into deploy pipeline as a gate.
- [ ] Health check endpoint returns 200 only when Postgres + Qdrant + Redis are all up.
- [ ] Sentry receives a test error.
- [ ] Frontend live on Vercel, backend live on AWS, HTTPS.
- [ ] README enables a new dev to run locally without help.

---

*End of plan-of-record. **For the live day-by-day breakdown and current state, see [progress.md](progress.md).** Section 4 below was written for the original 3-day plan; it remains for reference but the active checklist is in progress.md.*
