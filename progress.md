# Implementation Progress

> **Plan:** [mvp-plan.md](mvp-plan.md)
> **Timeline:** 3 days solo · started 2026-05-05
> **Status legend:** ⬜ pending · 🟡 in-progress · ✅ done · ⛔ blocked · ⏭️ skipped (Phase 2)

---

## 🚧 Active Blockers

| Blocker | Needed for | Status |
|---|---|---|
| OpenAI API key | embeddings, chat, intent classifier | ⏳ user arranging |
| Twilio Verify OR MSG91 credentials | user OTP login | ⏳ user arranging |
| Meta WhatsApp Cloud API test number + token + verify token | WhatsApp bot | ⏳ user arranging |
| Meta-approved "Ping me" template | Ping button (24–48h approval) | ⏳ submit Day 1 morning |
| Qdrant Cloud account + URL + key | prod vector store (dev uses local Qdrant) | ⏳ user arranging |
| AWS account (RDS + EC2 + S3) | prod deploy | ⏳ user arranging |
| Vercel account | frontend deploy | ⏳ user arranging |
| Sentry DSN | error tracking | ⏳ user arranging (optional in dev) |

> None of the above blocks Day 1 *local* development. Only OpenAI key blocks the ingestion + chat pipeline (Day 2 morning onwards).

---

## 📅 Day 1 — Foundations + Admin + Ingestion start

### Hour 0–1 · Project bootstrap
- ✅ Root `docker-compose.yml` with postgres, qdrant, redis, backend, frontend (pinned versions)
- ✅ `backend/`: `package.json`, install runtime + dev deps (590 packages, no errors)
- ✅ `backend/`: `tsconfig.json` (strict, esModuleInterop, ES2022)
- ✅ `backend/`: `src/server.ts` + `src/app.ts` skeleton (helmet, cors, cookie-parser, pino-http with PII masking, error handler, ZodError translator, graceful shutdown). Boot verified: `/health` returns 200.
- ✅ `backend/`: Zod-validated env loader, AppError class, structured logger
- ✅ `backend/`: Dockerfile + `.dockerignore`
- ✅ `backend/`: `.env.example` with all keys
- ✅ `frontend/`: `create-next-app` scaffolded (Next 16.2.4 + React 19 + Tailwind v4 + ESLint + App Router + src dir)
- ⏭️ `frontend/`: ~~shadcn init~~ → skipped for MVP, building plain Tailwind components (faster for 3-day window; revisit Phase 2)
- ✅ `frontend/`: `.env.local.example` (NEXT_PUBLIC_API_URL)
- ✅ `frontend/`: Dockerfile + .dockerignore
- ✅ `frontend/`: Inter font swapped in for Geist; Motorola palette defined via Tailwind v4 `@theme` in globals.css; placeholder landing page renders "Motorola Sales Training"
- ✅ `.gitignore` (root) + initial git commit pushed to `origin/main`
- ✅ **Gate:** backend boots and `/health` returns 200; frontend boots in <1s and renders home page (verified via host npm; docker-compose run deferred — infra services tested when we wire Prisma in Hour 2-4)

### Hour 1–2 · Theme + layout
- ✅ Motorola palette in Tailwind v4 `@theme` (in `globals.css`, not `tailwind.config.ts` — Tailwind v4 change)
- ✅ Inter font via `next/font/google`
- ✅ Placeholder logo SVG (`/public/logo-placeholder.svg`)
- ✅ Reusable components: `Logo`, `TopNav`, `LanguageSwitcher`, `Footer`
- ✅ Root layout wraps every page in TopNav + Footer
- ✅ Home page rebuilt with brand-aligned hero + Sign in CTAs
- ⏭️ Admin sidebar + user mobile bottom-nav → deferred to Hour 4–6 (route-group layouts)
- ✅ Language switcher (English / Hinglish, persists to cookie; will wire `next-intl` Day 3)

### Hour 2–4 · Auth (admin email/password + user phone OTP)
- ✅ Prisma schema (11 models: Admin, User, OtpCode, TrainingModule, Section, Question, Source, Progress, ChatMessage, WebhookEvent, RagEval) + UserStatus enum + indexes
- ✅ Initial migration applied (`20260505094700_init`); Prisma client generated
- ✅ Singleton Prisma client (`src/config/prisma.ts`) with hot-reload-safe globalThis pattern
- ✅ Seed script (`prisma/seed.ts`) creates default admin (`admin@motorola.test` / `ChangeMe!123`)
- ✅ Postgres host port remapped to 55432 (native Postgres on 5432 was hijacking connections)
- ✅ `POST /api/auth/admin/login` (bcrypt + JWT 24h, sets httpOnly cookie)
- ✅ `POST /api/auth/user/request-otp` (console-fallback in dev; rate-limited 1/min + 5/hour per phone via Redis)
- ✅ `POST /api/auth/user/verify-otp` (returns 404 if phone not registered, 403 if account closed)
- ✅ `POST /api/auth/logout` (clears cookie)
- ✅ `GET /api/auth/me` (returns current session)
- ✅ `requireAuth(role?)` middleware (cookie-or-Bearer, role-aware)
- ✅ Singleton Redis client (`src/config/redis.ts`) + graceful disconnect on SIGTERM
- ✅ `/health/ready` endpoint pings postgres + redis (returns 503 if either is down)
- ✅ JWT util (`signJwt` / `verifyJwt`) with role validation
- ✅ OTP util: 6-digit codes, bcrypt-hashed at rest, 10-min TTL, prior unused codes invalidated on new request
- ✅ Frontend `/login` page — Sales Agent tab (phone → OTP → verify) + Admin tab (email/password); pill TabStrip; spinner button states; inline error/info banners; "Change number" / "Resend code" affordances
- ✅ `lib/api.ts` — fetch wrapper with `credentials: "include"`, `ApiError` class with `status` / `code` / `message` / `details`
- ✅ Placeholder `/admin` and `/agent` dashboards with client-side auth guard (calls `/api/auth/me`, redirects 401 → `/login`, role mismatch → `/login`)
- ✅ Logout button on both dashboards (POST `/api/auth/logout` then redirect)
- ✅ httpOnly cookie set by backend works cross-origin (verified locally)
- ✅ CORS allowlist on backend (`FRONTEND_ORIGIN`) — wired in app.ts
- ✅ **Smoke tested**: 10 curl flows — wrong creds → 401; right creds → 200 + cookie; /me with cookie → 200; /me without → 401; OTP request → 200 + 429 on retry; bad phone → 400 with Zod field errors; wrong OTP → 401

### Hour 4–6 · Admin user management
- ✅ `GET /api/admin/users` — paginated (page+pageSize), search by name/phone/email/city/storeId, status filter
- ✅ `POST /api/admin/users` — pre-checks phone + email uniqueness → clean 409 instead of Prisma P2002
- ✅ `GET /api/admin/users/:id`
- ✅ `PATCH /api/admin/users/:id/close` (status=CLOSED)
- ✅ `PATCH /api/admin/users/:id/reopen` (status=ACTIVE — useful for testing)
- ✅ All routes guarded by `requireAuth("admin")`
- ✅ Smoke tested 10 flows: list/auth/validation/create/conflict/close/filter/reopen/search/OTP for created user
- ✅ Frontend `/admin/users` — data table with debounced search (300ms), All/Active/Closed status toggle, page navigation, empty state with "Add the first one →" CTA
- ✅ Add User dialog — modal with backdrop blur, Escape-to-close, focus on first field on open, all 9 fields (name, email, phone, city, state, pincode, storeId, storePincode, language), per-field error from Zod backend response, top-level conflict error
- ✅ Close / Reopen action per row with optimistic UI update + spinner
- ✅ Shared `AdminShell` (sidebar with Dashboard / Users / Modules-soon, sign-out button, auth guard)
- ✅ Refactored `/admin` dashboard to use the shell with stat-style cards
- ⏭️ ~~OTP-verify-on-create~~ → simplified for MVP: admin trusts the phone, agent verifies via OTP at first sign-in

### Hour 6–9 · Training module CRUD
- ✅ `GET /api/admin/modules` — paginated list with section/source counts, search, status filter
- ✅ `POST /api/admin/modules` (title, productName, modelName, category, description)
- ✅ `GET /api/admin/modules/:id` — module detail with sections (ordered) + nested questions + sources
- ✅ `PATCH /api/admin/modules/:id` — update fields (partial)
- ✅ `DELETE /api/admin/modules/:id` — cascades to sections / questions / sources
- ✅ `POST /api/admin/modules/:id/publish` — `{isPublished: bool}` toggle
- ✅ `POST /api/admin/modules/:id/sections` (auto-orders if not given; videoUrl/imageUrl/externalLinks)
- ✅ `PATCH /api/admin/sections/:id` — partial update
- ✅ `DELETE /api/admin/sections/:id`
- ✅ `POST /api/admin/sections/:id/questions` — discriminated MCQ vs open with `superRefine` (answer must be in options for MCQ)
- ✅ `DELETE /api/admin/questions/:id`
- ✅ All routes guarded by `requireAuth("admin")`
- ✅ Smoke tested 10 flows incl. validation rejection on bad MCQ answer
- ⬜ `POST /api/admin/modules/:id/sources` (multipart upload → enqueue ingestion) — Step 7d
- ⬜ Frontend `/admin/modules` (list + Create + editor) — Step 7b/c
- ⬜ Manually create the Edge 70 Pro Nightography module via UI

### Hour 9–12 · Ingestion pipeline (BullMQ)
- ⬜ `extractor.ts` (pdf, docx, pptx, txt, image OCR, link, text)
- ⬜ `chunker.ts` (~800 tokens, 100 overlap, section-aware)
- ⬜ `embedder.ts` (OpenAI batch 96 + Redis cache + retry)
- ⬜ `vectorStore.ts` (Qdrant collection + payload schema)
- ⬜ `ingest.service.ts` (orchestrator)
- ⬜ `ingest.worker.ts` (BullMQ worker, attempts:3, exp backoff)
- ⬜ Admin UI source-status polling (every 3s)
- ⬜ **Gate:** Edge 70 Pro PDF → ~30–50 chunks visible in Qdrant dashboard

### Hour 12–14 · Wrap Day 1
- ⬜ README quick-start
- ⬜ Pre-create AWS RDS Postgres instance (provision in background)
- ⬜ Verify WhatsApp template submission status
- ⬜ Push to GitHub `main`
- ⬜ End-of-Day-1 demo gate (6 checks from plan §4 wrap)

---

## 📅 Day 2 — Chat brain + User dashboard

### Hour 0–2 · User dashboard + module reader
- ⬜ `GET /api/user/me/modules`
- ⬜ `GET /api/user/modules/:id`
- ⬜ `/agent/dashboard` (card list with progress bars)
- ⬜ `/agent/modules/[id]` (section reader, video iframe, image, "Continue to quiz")

### Hour 2–4 · Quizzes + progress
- ⬜ `POST /api/user/sections/:id/attempt`
- ⬜ MCQ exact-match
- ⬜ Open-question grading via gpt-4o-mini (with retries)
- ⬜ `Progress` row write
- ⬜ Quiz UI (one question at a time, lock-next-on-fail)

### Hour 4–6 · RAG chat endpoint (Section 4.5 pipeline)
- ⬜ `POST /api/chat/internal`
- ⬜ Conversation history loader (last 6 turns)
- ⬜ Language detector
- ⬜ Query rewriter
- ⬜ Intent classifier (JSON mode)
- ⬜ Qdrant retrieval (top-k=8, optional product filter)
- ⬜ Confidence gate (skip LLM if low)
- ⬜ Intent-specific prompts (versioned constants)
- ⬜ Self-check pass
- ⬜ Structured logging (intent, lang, retrievalMax, tokens, latency)
- ⬜ Refusal templates (en + hinglish)
- ⬜ Circuit breaker (opossum) on OpenAI
- ⬜ Eval set JSON + `npm run eval` script
- ⬜ Admin `/admin/chat-test` debug page
- ⬜ **Gate:** `npm run eval` passes

### Hour 6–9 · WhatsApp bot
- ⬜ Meta webhook GET verify
- ⬜ POST webhook with Redis idempotency (SETNX)
- ⬜ Phone → User lookup, account-closed guard
- ⬜ Enqueue to BullMQ chat queue, 200 response <50ms
- ⬜ Chat worker calls RAG pipeline → sends via Graph API (3 retries)
- ⬜ "Ping me" button + template send
- ⬜ Image-message graceful decline
- ⬜ E2E test on real phone with seeded module (3 questions)

---

## 📅 Day 3 — Polish + Deploy

### Hour 0–1 · Multi-language polish
- ⬜ `next-intl` setup + `en.json` + `hinglish.json`
- ⬜ Per-message language detection wired into chat reply
- ⬜ Refusal templates verified in both languages

### Hour 1–2 · Mobile responsiveness pass
- ⬜ Test all pages at 375px and 414px
- ⬜ Tap targets ≥44px, sticky bottom nav, large fonts

### Hour 2–3 · Cross-origin auth check (before deploy)
- ⬜ Test sameSite=none + credentials:include on a staging host
- ⬜ Verify cookie sets across `app.<domain>` ↔ `api.<domain>`

### Hour 3–6 · Deployment
- ⬜ Frontend → Vercel (env vars set)
- ⬜ Backend → AWS EC2 (Docker + Nginx + Certbot)
- ⬜ DB → AWS RDS Postgres (already pre-created Day 1)
- ⬜ Qdrant → Qdrant Cloud cluster
- ⬜ S3 bucket for uploads (block public access, presigned URLs)
- ⬜ DNS: `app.<domain>` → Vercel, `api.<domain>` → EC2 EIP
- ⬜ Sentry DSN wired up + test error fired

### Hour 6–8 · Final QA + handover
- ⬜ Smoke test on real phone (admin → user → quiz → ping → WhatsApp → both languages)
- ⬜ `npm run eval` passes against prod
- ⬜ README updated with prod URLs
- ⬜ 3-min Loom for manager
- ⬜ All Definition-of-Done items in [mvp-plan.md §10](mvp-plan.md) ticked

---

## 📓 Daily Log

### 2026-05-05 (Day 1)
- Plan locked, progress tracker created.
- Toolchain verified: Node 22.18.0, npm 10.9.3, Docker 29.2.1, Git 2.51.
- Awaiting: OpenAI/Twilio/Meta/AWS/Vercel/Sentry/Qdrant accounts (user arranging).
- Starting bootstrap (Hour 0–1).

### 2026-05-06 (Day 2)
- _(to be filled)_

### 2026-05-07 (Day 3)
- _(to be filled)_
