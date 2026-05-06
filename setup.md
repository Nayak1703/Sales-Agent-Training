# Setup Checklist — what YOU need to arrange

> **How to use this doc:** Tick each box as you finish it. Each item says **WHAT** the credential does, **HOW** to get it (step-by-step), and **WHERE** to paste it.

> **Scope (locked 2026-05-07):** demo runs **on your laptop** — no AWS, no Vercel, no domain. The only public-facing thing is the WhatsApp webhook, which we expose via **ngrok** during the demo.

> **Total upfront cost: ~$1–2** (your existing OpenRouter credit covers all LLM + embedding calls). Everything else is free.

---

## ✅ DONE — Already Working

### 1. OpenRouter API key — `OPENROUTER_API_KEY` ✅

**Status:** Key is in `backend/.env`, smoke tested end-to-end.

- [x] OpenRouter account created & credits loaded
- [x] API key generated and pasted in `backend/.env`
- [x] Embeddings (`text-embedding-3-small`) verified working
- [x] Chat (`gpt-4o-mini`) verified working
- [x] Section generation verified working

### 2. Docker services (Postgres + Qdrant + Redis) ✅

**Status:** Running via `docker compose up -d`. All healthy.

- [x] Docker installed (Docker 29.2.1)
- [x] `docker compose up -d` starts Postgres (port 55432), Qdrant (port 6333), Redis (port 6379)
- [x] Postgres migrated (`npx prisma migrate deploy`)
- [x] Admin user seeded (`npm run seed`)
- [x] Qdrant collection `motorola_kb` auto-created on boot

### 3. Backend running ✅

**Status:** `npm run dev` in `backend/` → http://localhost:4000

- [x] Express + TypeScript + tsx watch
- [x] Auth (admin email/password + agent phone/OTP)
- [x] Admin CRUD (users, modules, sections, questions, sources)
- [x] File ingestion pipeline (upload → extract → chunk → embed → Qdrant)
- [x] AI section generator (gpt-4o-mini via OpenRouter)
- [x] Health check: http://localhost:4000/health

### 4. Frontend running ✅

**Status:** `npm run dev` in `frontend/` → http://localhost:3000

- [x] Next.js 16 + React 19 + Tailwind v4
- [x] Login page (admin + agent tabs)
- [x] Admin dashboard, user management, module wizard
- [x] Dark premium Motorola-branded theme

---

## 🟧 PENDING — For WhatsApp Bot (Day 4)

### 5. Meta WhatsApp Cloud API — for the bot

**Why:** Free, official WhatsApp integration from Meta. The bot the agent talks to runs on this.

**What's tricky:** Sending the **first message ever** to a user requires an *approved template* — Meta reviews this in **24–48 hours**, sometimes longer. Submit ASAP.

**Cost:** Free for first 1,000 conversations/month.

- [ ] 1. Go to **https://developers.facebook.com/** → **"Get Started"**
- [ ] 2. Verify your developer account (phone, email)
- [ ] 3. **"My Apps"** → **"Create App"** → Use case: **"Other"** → App type: **"Business"** → Continue
- [ ] 4. App name: `Motorola Sales Bot` → Create app
- [ ] 5. Find **"WhatsApp"** product card → **"Set up"**
- [ ] 6. Note from **"API Setup"**:
      - **Phone number ID** → `WHATSAPP_PHONE_ID`
      - **Test phone number** (Meta gives this for free)
      - **Temporary access token** (24h — generate a permanent one next)
- [ ] 7. Generate **permanent token**: App Settings → Basic → copy App ID → Business Settings → System Users → Add → Generate New Token → permissions: `whatsapp_business_messaging`, `whatsapp_business_management` → `WHATSAPP_TOKEN`
- [ ] 8. Pick a verify token (any random string): `WHATSAPP_VERIFY_TOKEN`
- [ ] 9. **Submit "Ping me" template** (24–48h approval):
      - Category: **Utility**, Name: `motorola_ping`, Language: English
      - Body: `Hi {{1}}, your Motorola sales assistant is here. Reply with any product question or customer-handling question — answers come from your training material.`
- [ ] 10. Open `backend/.env` and fill in:
      ```
      WHATSAPP_PHONE_ID=...
      WHATSAPP_TOKEN=...
      WHATSAPP_VERIFY_TOKEN=swift-mocha-anchor-77
      ```

### 6. ngrok — expose webhook for WhatsApp during demo

The backend's WhatsApp webhook is at `POST /api/whatsapp/webhook`. Meta needs a public HTTPS URL — ngrok forwards their requests into your local backend.

- [ ] 1. Install ngrok: https://ngrok.com/download
- [ ] 2. Sign up for free account at https://dashboard.ngrok.com → copy your auth token
- [ ] 3. `ngrok config add-authtoken <your-token>` (one-time)
- [ ] 4. **Right before the demo:** open a new terminal and run
       ```
       ngrok http 4000
       ```
       This prints a forwarding URL like `https://abc123.ngrok-free.app`.
- [ ] 5. Go to your Meta app dashboard → WhatsApp → Configuration →
        **Edit webhook**:
        - Callback URL: `https://<your-ngrok-url>/api/whatsapp/webhook`
        - Verify token: paste the same value you set as `WHATSAPP_VERIFY_TOKEN` in `backend/.env`
        - Click **Verify and save** → Meta will hit your webhook with a GET
          and your backend will echo the challenge → success.
- [ ] 6. Subscribe to the **`messages`** webhook field (in the same page).
- [ ] 7. From the Meta API tester, send "hi" to your test number → backend logs
        should show the inbound message → bot replies via Graph API.

> **Heads up:** ngrok's free URL changes every time you run it. Update the Meta
> webhook URL whenever you restart ngrok during the demo prep, but typically
> you start ngrok once and leave it running through the demo.

### 7. Twilio Verify (OPTIONAL — only for real SMS OTP)

**Why:** For production. **Not needed for demo** — the app shows OTP on-screen in dev mode.

- [ ] Skip for now. Console fallback works fine for testing.

---

## ⏭️ DEFERRED — Not Needed for Localhost Demo

### ~~AWS (EC2 + RDS + S3)~~ — SKIPPED
> Not deploying to AWS. Everything runs locally. Files stored in `./uploads` folder.

### ~~Vercel~~ — SKIPPED
> Frontend runs locally via `npm run dev`.

### ~~Qdrant Cloud~~ — SKIPPED
> Qdrant runs locally in Docker at `localhost:6333`.

### ~~Domain~~ — SKIPPED
> No domain needed for localhost demo.

### ~~Sentry~~ — OPTIONAL
> Nice to have but not blocking. Add later if desired.

---

## 🔒 Reminder: never commit `.env`

`backend/.env` is in `.gitignore`. The keys you paste there stay on your machine. Only the placeholder `.env.example` (with empty values) is committed.

---

## Quick Start (for anyone new)

```bash
# 1. Start infrastructure
docker compose up -d

# 2. Install dependencies
cd backend && npm install && cd ..
cd frontend && npm install && cd ..

# 3. Run migrations + seed admin
cd backend
npx prisma migrate deploy
npm run seed

# 4. Start backend
npm run dev

# 5. In another terminal — start frontend
cd frontend
npm run dev

# 6. Open in browser
# http://localhost:3000        (frontend)
# http://localhost:4000/health (backend health check)
# http://localhost:6333/dashboard (Qdrant dashboard)
```

**Default admin credentials:**
- Email: `admin@motorola.test`
- Password: `ChangeMe!123`
