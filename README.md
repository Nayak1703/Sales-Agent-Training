# Motorola Sales Agent Training & Assistance

> AI-assisted training platform for Motorola sales agents. Admin uploads product material → an LLM drafts training sections + quizzes → agents learn section-by-section → a knowledge-base-grounded WhatsApp bot answers product + customer-objection questions during real interactions.
>
> **Status:** ✅ Demo-ready (localhost). 47 commits on `main`. Built solo, ~5 working days.

**🌐 Live demo:** https://motorola.schbanglabs.com/

**Admin login (live + local seed):**
- Email: `admin@moto.com`
- Password: `motoAdmin@123`

> Agent login uses phone + OTP (in dev/demo the OTP is shown directly on the login form — no Twilio needed).

**Live docs in this repo:**
- [`docs/mvp-plan.md`](docs/mvp-plan.md) — full architecture spec (RAG pipeline, schema, AI reliability layer)
- [`docs/DEPLOY-DOKPLOY.md`](docs/DEPLOY-DOKPLOY.md) — production deploy plan (Dokploy + EC2 + RDS)
- [`docs/LOCAL-DEV-AGAINST-PROD.md`](docs/LOCAL-DEV-AGAINST-PROD.md) — run local backend/frontend against prod data via SSH tunnel
- [`docs/setup.md`](docs/setup.md) — operator checklist for the optional Meta WhatsApp step

---

## What's implemented

### Admin side
- **Email/password login** with bcrypt + JWT cookie
- **Sales Agent CRUD** — paginated table, debounced search, status filter, Add User dialog, close/reopen, optimistic UI
- **AI-assisted module wizard:**
  1. Create the module shell (title, productName, modelName, category, description)
  2. **Sources tab:** drag-drop file upload (PDF / DOCX / PPTX / TXT / image OCR / paste-text / paste-link). Live status polling: pending → processing → processed.
  3. **Sections tab:** ✨ Generate sections — `gpt-4o-mini` drafts 4–7 journey-style sections from the uploaded sources, each with 4–5 quiz questions. Source-grounded prompt (only uses content present in your PDFs).
  4. Per-section title/body inline edit + per-question editor (type toggle MCQ ↔ Open, MCQ option grid with grip-reorder + radio-correct, validate before save).
  5. **Publish tab:** readiness checklist + gated publish.
- **Per-user progress audit** — `/admin/users/[id]/progress` shows every published module's sections, the agent's status / score / attempts, and **the exact answers they typed for each question** with the grader's verdict.
- **Bot playground** — `/admin/chat-test` lets admin talk to the same RAG bot the WhatsApp webhook serves, with metadata for each reply (intent, language, retrievalMax, latencyMs, refused, source count) so you can iterate on prompt + retrieval quality.

### Agent side
- **Phone + OTP login.** In dev the OTP is shown on the login form (no Twilio needed); in prod it dispatches via Twilio Verify (currently a Phase-2 wiring stub).
- **Module dashboard** — gradient cover cards with per-module progress bars, "Ping me on WhatsApp" button.
- **Section-by-section reader** — sidebar with status icons (Done / Current / Locked), main panel with markdown body, YouTube video embeds, link preview pills.
- **Quiz** at the end of each section — MCQ (radio cards) + open-ended (LLM-graded). 4–5 questions per section. Pass to unlock the next section.
- **Quiz revisits show prior answers + grader feedback** — agent doesn't lose context of what they got wrong.

### Bot brain (RAG pipeline)
The same pipeline serves both `/admin/chat-test` and the WhatsApp webhook:

1. Load up to 6 prior turns of conversation history for the caller (so "does it support 4k?" works after asking about a product earlier in the thread).
2. Single LLM call returns `{language, intent, standaloneQuery, productHint}`. Intents: `product_info` / `objection_handling` / `smalltalk` / `unknown`. Languages: `en` / `hinglish` / `deva-hindi`.
3. Smalltalk + unknown short-circuit with canned replies (no retrieval, no second LLM call).
4. Embed the standalone query → Qdrant top-k=8.
5. Confidence gate: if no chunk scores above 0.45 OR fewer than 3 chunks above 0.35, **refuse without calling the LLM** (zero hallucinations).
6. Intent-specific system prompt (factual product info vs. ready-to-speak objection-handling lines).
7. Persist user + assistant messages with full observability (intent, language, retrievalMax, refused flag, latency, token counts).

Refusal templates are localised (English / Hinglish / Devanagari Hindi). Soft-fail on any external call so the bot always replies.

### WhatsApp bot
- `GET /api/whatsapp/webhook` — Meta verify echoes `hub.challenge` if token matches.
- `POST /api/whatsapp/webhook` — Redis SETNX idempotency on `wamid` (24h TTL); user lookup by E.164 phone; account-closed guard; non-text messages politely declined; text messages enqueued to BullMQ; webhook returns 200 in <50ms.
- BullMQ worker (concurrency 4, 3 retries, exp backoff) → calls the RAG pipeline → sends reply via Meta Graph API.
- `POST /api/user/me/whatsapp/ping` dispatches the approved utility template to open Meta's 24-hour conversation window.
- Dev fallback: with no Meta credentials configured, every "send" logs to backend instead of calling Graph — so the **whole pipeline runs end-to-end without ngrok / Meta** during development.

The Meta credential setup itself is the only thing left for a real-phone WhatsApp demo. See [`docs/setup.md` §1](docs/setup.md).

---

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 16 (App Router) + React 19 + Tailwind v4 + lucide-react |
| Backend | Node 20 + Express + TypeScript + `tsx watch` |
| ORM | Prisma (Postgres 16) |
| Vector DB | Qdrant 1.11 (local Docker) |
| Queue / cache / OTP | Redis 7 + BullMQ |
| LLM provider | **OpenRouter** — single key for `openai/gpt-4o-mini` (chat) + `openai/text-embedding-3-small` (embeddings) |
| File parsing | `pdf-parse`, `mammoth` (docx), `officeparser` (pptx), `tesseract.js` (image OCR), `cheerio` (HTML) |
| Validation | Zod (every request body, every env var, every LLM JSON output) |
| Logging | pino (PII-masked phone numbers; structured) |
| Observability hooks | Sentry-ready (DSN optional) |
| Auth | bcryptjs + JWT (cookie-based, sameSite-aware) |
| Resilience | `rate-limiter-flexible` for OTP throttling; `opossum` available for circuit-breaking |

---

## Quick start (local)

> Requires Docker Desktop, Node 20+, npm.

```bash
# 1. Clone
git clone https://github.com/Schbang-Labs/motorola-sales-training.git
cd motorola-sales-training

# 2. Start infra (Postgres / Qdrant / Redis)
docker compose up -d

# 3. Install + migrate + seed admin
cd backend
cp .env.example .env
# → open backend/.env and paste your OPENROUTER_API_KEY (see docs/setup.md §1)
npm install
npx prisma migrate deploy
npm run seed

# 4. Start backend
npm run dev
# → http://localhost:4000

# 5. In another terminal — start frontend
cd frontend
cp .env.local.example .env.local
npm install
npm run dev
# → http://localhost:3000
```

| URL | What |
|---|---|
| http://localhost:3000 | App (login lands here) |
| http://localhost:4000/health | Backend liveness |
| http://localhost:4000/health/ready | Backend + Postgres + Redis + Qdrant |
| http://localhost:6333/dashboard | Qdrant collection browser |

**Default admin:** `admin@moto.com` / `motoAdmin@123` (set via `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` in `backend/.env`)

---

## Demo walkthrough (no Meta / no ngrok needed)

1. **Sign in as admin** → http://localhost:3000/login (Admin tab)
2. **Add a sales agent** — Sidebar → Users → "+ Add user" with your real phone (the dev OTP shows on the login screen).
3. **Create a module** — Sidebar → Modules → "+ New module"
   - Title: *Edge 70 Pro — Nightography*
   - Product: *Motorola Edge 70 Pro* / Model: *Edge 70 Pro* / Category: *Smartphone Camera*
4. **Sources tab** → drag-drop your PDF → wait ~5s for status: processed.
5. **Sections tab** → ✨ **Generate sections** → optional instruction (*"Focus on Indian retail floor agents, include Samsung competitor angles"*) → 30–60s.
6. **Per-section editor:** expand any section, hover over a question → use the pencil to fix any LLM mistakes (e.g. wrong correct-answer marker on an MCQ).
7. **Publish tab** → readiness checklist all green → Publish.
8. **Sign out, sign in as the agent** — phone number you added → grab the dev OTP → land on the agent dashboard → take the quizzes section by section.
9. **Sign out, back as admin** → Users → click Progress next to the agent → see their answers, score, and grader feedback per question.
10. **Bot tester** — Sidebar → Bot tester. Try:
    - *What sensor does the Edge 70 Pro use for night photography?*
    - *does it support 4k recording* ← bot uses prior context, no need to repeat the product name
    - *client bol raha hai camera Samsung jaisa nahi hai, kya bolun?*
    - *What is the price of iPhone 15?* ← out-of-KB, polite refusal

---

## Repo layout

```
motorola/
├─ backend/                        # Node + Express + Prisma
│  ├─ prisma/
│  │  ├─ schema.prisma             # Models: Admin, User, TrainingModule, Section,
│  │  │                            # Question, Source, Progress, ChatMessage, ...
│  │  └─ migrations/
│  ├─ src/
│  │  ├─ config/                   # env (Zod), prisma, redis, qdrant, openai
│  │  ├─ middleware/               # error-handler, require-auth
│  │  ├─ modules/
│  │  │  ├─ auth/                  # admin login + agent OTP + JWT cookie
│  │  │  ├─ users/                 # admin → CRUD on agents + per-user progress
│  │  │  ├─ user/                  # agent → list modules + take quizzes + ping
│  │  │  ├─ training/              # module / section / question CRUD + generate
│  │  │  ├─ ingestion/             # extractor, chunker, embedder, vector-store, BullMQ worker
│  │  │  ├─ chat/                  # RAG pipeline + classifier + refusals
│  │  │  └─ whatsapp/              # webhook + Graph API client + queue
│  │  ├─ utils/                    # logger, errors, jwt, otp
│  │  ├─ app.ts                    # Express app
│  │  └─ server.ts                 # http listen + boot tasks + graceful shutdown
│  └─ uploads/                     # local file storage (gitignored, dev only)
├─ frontend/                       # Next.js 16
│  └─ src/app/
│     ├─ login/                    # admin + agent tabs
│     ├─ admin/
│     │  ├─ page.tsx               # dashboard
│     │  ├─ users/                 # list + dialogs + per-user progress audit
│     │  ├─ modules/               # list + new + [id]/(overview|sources|sections|publish)
│     │  └─ chat-test/             # bot playground with metadata strip
│     └─ agent/
│        ├─ page.tsx               # module list + Ping me button
│        └─ modules/[id]/          # reader + quiz UI
├─ docker-compose.yml              # postgres / qdrant / redis services
├─ docs/
│  ├─ mvp-plan.md                  # full architecture (RAG, AI reliability, schema)
│  ├─ DEPLOY-DOKPLOY.md            # production deploy plan
│  ├─ LOCAL-DEV-AGAINST-PROD.md    # local dev pointed at prod data
│  └─ setup.md                     # operator checklist (Meta WhatsApp + ngrok)
└─ README.md                       # this file
```

---

## What's NOT in this MVP (deliberately)

- **AWS / Vercel / Qdrant Cloud / domain** — running everything on Docker locally for the demo.
- **Real WhatsApp transport** — code is fully wired but Meta's app + template-approval is the operator's external arrangement (`docs/setup.md`). The bot itself works in `/admin/chat-test` without any of this.
- **Section URL ingestion** (YouTube / Drive / web scrapers) — links shown to agents as preview cards but content not embedded into the KB.
- **Voice quizzes** (STT + TTS) — interface left clean for Phase 2.
- **WhatsApp image Q&A** — text-only for MVP.
- **Eval harness with `npm run eval`** — admin can iterate via `/admin/chat-test` for now.
- **Per-question regenerate** — admin can regenerate a whole module or hand-edit per question.
- **Drag-to-reorder sections.**
- **X-Hub-Signature-256 HMAC** verification on the WhatsApp webhook.
- **Reranker** (Cohere / `bge-reranker-base`) on top of Qdrant.

Everything above was tracked under "Phase 2 backlog" in the now-removed `progress.md`.

---

## Common operations

### Reset to a clean slate (drop modules + users + Qdrant points)

```bash
# from repo root
docker exec moto-postgres psql -U moto -d moto -c '
  DELETE FROM "ChatMessage";
  DELETE FROM "Progress";
  DELETE FROM "Source";
  DELETE FROM "TrainingModule";
  DELETE FROM "User";
'
curl -X DELETE http://localhost:6333/collections/motorola_kb
curl -X PUT http://localhost:6333/collections/motorola_kb \
  -H "Content-Type: application/json" \
  -d '{"vectors":{"size":1536,"distance":"Cosine"}}'
rm -f backend/uploads/*
cd backend && npm run seed   # re-seed the admin user
```

### Stop a port that's stuck (e.g. 4000)

PowerShell:
```powershell
Stop-Process -Id (Get-NetTCPConnection -LocalPort 4000 -State Listen).OwningProcess -Force
```

### Inspect Postgres / Redis

| Tool | Command |
|---|---|
| Prisma Studio (web) | `cd backend && npx prisma studio` |
| psql (CLI) | `docker exec -it moto-postgres psql -U moto -d moto` |
| redis-cli (CLI) | `docker exec -it moto-redis redis-cli` |
| Qdrant dashboard (web) | http://localhost:6333/dashboard |

---

## License

Private — Schbang Labs internal.
