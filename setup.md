# Setup Checklist — what's left to arrange

> **Build status:** ✅ feature-complete and pushed. The whole product runs on your laptop right now.
> **What's left:** **only the WhatsApp half** of the demo needs external arrangement (Meta credentials + ngrok). Everything else is testable today.
> **Cost so far:** ~$1–2 of your existing OpenRouter credit.

---

## ✅ Already working

| | What | How to verify |
|---|---|---|
| 1 | OpenRouter key | `OPENROUTER_API_KEY` set in `backend/.env`. Embeddings + chat both wired to OpenRouter (`openai/text-embedding-3-small` + `openai/gpt-4o-mini`). |
| 2 | Docker services | `docker compose ps` — postgres / qdrant / redis all `healthy`. |
| 3 | Backend | `npm run dev` in `backend/` → http://localhost:4000. `/health/ready` returns 200 with all 3 deps OK. |
| 4 | Frontend | `npm run dev` in `frontend/` → http://localhost:3000. Dark Motorola-branded UI. |
| 5 | Admin flow | Sign in → create module → upload PDF → ✨ generate sections → review/edit → publish. |
| 6 | Agent flow | Sign in via dev OTP (shown on screen) → take section quiz → progress advances. |
| 7 | Admin audit | `/admin/users/[id]/progress` shows section attempts + per-question verdicts. |
| 8 | Bot playground | `/admin/chat-test` — talk to the RAG bot directly. EN / Hinglish / Devanagari all reply correctly; out-of-KB refuses politely. |

**Default admin:** `admin@motorola.test` / `ChangeMe!123`

---

## 🟧 Remaining — only for the WhatsApp-on-real-phone demo

If you'll demo the WhatsApp bot on a real handset, you need these. **The `/admin/chat-test` page already proves the bot logic; only do the steps below if you specifically want a phone-to-phone WhatsApp demo.**

### Step 1 · Meta WhatsApp Cloud API

The long pole is template approval (24–48h Meta review). **Start this NOW even if you'll demo later.**

- [ ] 1. Open **https://developers.facebook.com/** → **"Get Started"** (uses your Facebook account)
- [ ] 2. Verify your developer account (phone, email)
- [ ] 3. **My Apps** → **Create App** → use case: **Other** → app type: **Business**
- [ ] 4. App name: `Motorola Sales Bot` → Create
- [ ] 5. **WhatsApp** product card → **Set up**
- [ ] 6. From **API Setup**, note:
      - **Phone number ID** → goes into `WHATSAPP_PHONE_ID`
      - **Test phone number** (Meta gives you one for free)
      - **Temporary access token** (24h — generate a permanent one in step 7)
- [ ] 7. Generate a **permanent token**:
      - **Business Settings** (top-right gear) → **System Users** → **Add**
      - Name: `Motorola Bot Admin` → Role: Admin
      - Click your new user → **Add Assets** → assign your WhatsApp app
      - **Generate New Token** → permissions: `whatsapp_business_messaging` + `whatsapp_business_management` → **Token never expires**
      - Copy → goes into `WHATSAPP_TOKEN`
- [ ] 8. Pick a **verify token** (any random string). Generator: https://1password.com/password-generator → "Memorable". Save → goes into `WHATSAPP_VERIFY_TOKEN`. Example: `swift-mocha-anchor-77`.
- [ ] 9. **Submit the `motorola_ping` template** for approval (24–48h):
      - WhatsApp dashboard → **Message Templates** → **Create Template**
      - Category: **Utility**, Name: `motorola_ping`, Language: **English**
      - Body: `Hi {{1}}, your Motorola sales assistant is here. Reply with any product question or customer-handling question — answers come from your training material.`
      - Submit. Email arrives when Meta approves (or rejects — utility templates almost always pass).
- [ ] 10. Open `D:\schbang\motorola\backend\.env` and fill the three values:
      ```
      WHATSAPP_PHONE_ID=...
      WHATSAPP_TOKEN=...
      WHATSAPP_VERIFY_TOKEN=swift-mocha-anchor-77
      ```
- [ ] 11. Restart backend (`Ctrl+C` then `npm run dev`).

### Step 2 · ngrok (right before the demo)

Meta needs a public HTTPS URL for the webhook. ngrok forwards their requests into your localhost backend.

- [ ] 1. Install ngrok: https://ngrok.com/download
- [ ] 2. Sign up at https://dashboard.ngrok.com → copy your auth token
- [ ] 3. One-time: `ngrok config add-authtoken <your-token>`
- [ ] 4. **At demo time**, in a new terminal: `ngrok http 4000`
       — copy the `https://abc123.ngrok-free.app` URL
- [ ] 5. Meta dashboard → **WhatsApp → Configuration → Edit webhook**:
       - Callback URL: `https://<your-ngrok-url>/api/whatsapp/webhook`
       - Verify token: paste the same value as `WHATSAPP_VERIFY_TOKEN` in `.env`
       - Click **Verify and save** → if your backend is running, Meta hits your webhook with a GET and gets the challenge echoed → success
- [ ] 6. In the same page, **subscribe to the `messages` field**.
- [ ] 7. From the Meta API tester, send "hi" to your test number → backend logs show the inbound message → bot replies on the test number's WhatsApp.

> **ngrok free URL changes per run.** Whenever you restart ngrok, paste the new URL into Meta's webhook config. Typically you start ngrok once at the start of demo prep and leave it.

---

## ⏭️ Explicitly skipped

These were in the original plan but are out of scope for the localhost demo. The code is structured so any of them can be wired later in <1 day.

- AWS (EC2 + RDS + S3) — running everything via `docker compose up` instead.
- Vercel — frontend runs locally via `npm run dev`.
- Qdrant Cloud — using the local Docker Qdrant.
- Custom domain / HTTPS — ngrok is the only public surface.
- Sentry — backend logs (pino) cover ops needs for the demo.
- Twilio Verify (real SMS OTP) — dev OTP shown on the login form is enough for testing; trivially swappable later.

---

## 🔒 Reminder: never commit `.env`

`backend/.env` is gitignored. The keys you paste there stay on your machine. If you ever accidentally commit one:

1. Rotate the key immediately at the provider's dashboard
2. `git rm --cached backend/.env && git commit -m "remove leaked env"`
3. Force-push — or accept the secret is in history and rotate **every** credential

---

## Quick start (for anyone new cloning the repo)

```bash
# 1. Start infrastructure
docker compose up -d

# 2. Install dependencies
cd backend && npm install && cd ..
cd frontend && npm install && cd ..

# 3. Migrate + seed admin (first time only)
cd backend
npx prisma migrate deploy
npm run seed
cd ..

# 4. Backend
cd backend
npm run dev
# → http://localhost:4000

# 5. Frontend (in a second terminal)
cd frontend
npm run dev
# → http://localhost:3000
```

Open in browser:

| URL | What |
|---|---|
| http://localhost:3000 | Frontend (admin + agent UIs) |
| http://localhost:4000/health/ready | Backend health (all 3 deps) |
| http://localhost:6333/dashboard | Qdrant collection viewer |

**Default admin:** `admin@motorola.test` / `ChangeMe!123`

**To clear all data (modules / users / Qdrant points):** see the wipe script we ran earlier — `DELETE FROM "TrainingModule"; DELETE FROM "User"; DELETE FROM "ChatMessage";` + `DELETE/PUT` on the Qdrant `motorola_kb` collection. Re-seed admin via `npm run seed`.
