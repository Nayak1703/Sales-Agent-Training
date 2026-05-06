# Setup Checklist — what YOU need to arrange

> **How to use this doc:** Tick each box as you finish it. Each item says **WHAT** the credential does, **HOW** to get it (step-by-step), and **WHERE** to paste it. Some are free, some have a free tier, none should cost more than a few dollars for the whole build.

> **Total upfront cost: ~$5** (just the OpenAI starter credit). Everything else has free tiers that comfortably cover MVP + demo.

---

## 🟥 BEFORE WE CONTINUE — BLOCKING

Without this, I can't run ingestion or LLM-touching endpoints.

### 1. OpenRouter API key — `OPENROUTER_API_KEY`

**Why this single key covers everything:** OpenRouter is an OpenAI-compatible gateway that exposes **both** chat models (`openai/gpt-4o-mini`) **and** embedding models (`openai/text-embedding-3-small`) under one billing relationship. One signup, one key, one bill.

**Cost:** ~$1–2 covers the entire build and demo. Per call:
- Embeddings: ~$0.02 per 1M tokens (your full Edge 70 Pro PDF embeds for ~1¢)
- gpt-4o-mini chat: ~$0.15 / $0.60 per 1M input / output tokens

**Steps (you've already done #1–3, just rotate + paste):**

- [x] 1. ~~https://openrouter.ai → Sign up~~ — done
- [x] 2. ~~Add credit~~ — done (paid account)
- [ ] 3. **Rotate the key you accidentally pasted in chat** (assume leaked):
      - Go to **https://openrouter.ai/settings/keys**
      - Delete the existing "Motorola Agent" key (the one ending `…b56`)
      - Click **"Create Key"**
      - Name: `Motorola Agent`
      - Set a **Credit limit** (e.g. `$5`) — caps blast radius if leaked again
      - Copy the new `sk-or-v1-...` key
- [ ] 4. Open `D:\schbang\motorola\backend\.env` in your editor
- [ ] 5. Find the line `OPENROUTER_API_KEY=` (recently renamed; if you still see `OPENAI_API_KEY=`, replace the variable name too)
- [ ] 6. Paste the key right after the `=`, no spaces, no quotes:
      ```
      OPENROUTER_API_KEY=sk-or-v1-...
      ```
- [ ] 7. Save the file
- [ ] 8. **Restart** the backend (Ctrl+C in the terminal running `npm run dev`, then `npm run dev` again — env loader runs only at boot)

> **Important:** never paste API keys into chat, screenshots, GitHub issues, Slack, etc. They equal real money. Pattern is: paste only into `.env` on your machine.

**Then reply: "OpenRouter key rotated and in .env."** I'll resume Step 7d immediately.

---

## 🟧 THIS WEEK — start early because of approval delays

### 2. Meta WhatsApp Cloud API — for the bot

**Why:** Free, official WhatsApp integration from Meta. The bot the agent talks to runs on this.

**What's tricky:** Sending the **first message ever** to a user requires an *approved template* — Meta reviews this in **24–48 hours**, sometimes longer. Submit ASAP so it's ready when we wire the bot on Day 4.

**Cost:** Free for first 1,000 conversations/month (more than enough for MVP + demo).

**Steps:**

- [ ] 1. Go to **https://developers.facebook.com/** and click **"Get Started"** (uses your Facebook account; create one if you don't have one)
- [ ] 2. Verify your developer account (phone, email)
- [ ] 3. Click **"My Apps"** → **"Create App"**
- [ ] 4. Use case: **"Other"** → App type: **"Business"** → Continue
- [ ] 5. App name: `Motorola Sales Bot` → contact email → Create app
- [ ] 6. In the app dashboard, find the **"WhatsApp"** product card → click **"Set up"**
- [ ] 7. You'll land on the WhatsApp configuration page. Note these from the **"API Setup"** screen:
      - **Phone number ID** (long number, not a phone number) → save as `WHATSAPP_PHONE_ID`
      - **Test phone number** (e.g. +1 555…) — Meta gives you this for free; you'll send messages from it
      - **Temporary access token** — works for 24h; we'll generate a permanent one shortly
- [ ] 8. To generate a **permanent token** (so it doesn't expire mid-demo):
      - Go to **"App Settings → Basic"** → copy the **App ID**
      - Go to **"Business Settings"** (top-right gear icon) → **"Users → System Users"** → **"Add"**
      - Name: `Motorola Bot Admin` → Role: **Admin**
      - Click your new system user → **"Add Assets"** → assign your WhatsApp app
      - Click **"Generate New Token"** → app: your app → permissions: `whatsapp_business_messaging`, `whatsapp_business_management` → token never expires → Generate
      - Copy this token → save as `WHATSAPP_TOKEN`
- [ ] 9. **Pick a verify token** (any random string we'll use to confirm the webhook is ours):
      - Use this generator: https://1password.com/password-generator → pick "Memorable"
      - Save the result as `WHATSAPP_VERIFY_TOKEN` — example: `swift-mocha-anchor-77`
- [ ] 10. **Submit the "Ping me" message template** (24–48h approval):
       - In your WhatsApp app dashboard → **"Message Templates"** → **"Create Template"**
       - Category: **Utility**
       - Name: `motorola_ping`
       - Language: English
       - Header: *(none)*
       - Body:
         ```
         Hi {{1}}, your Motorola sales assistant is here.
         Reply with any product question or customer-handling question — answers come from your training material.
         ```
       - Footer: *(optional)* `Motorola Sales Training`
       - Buttons: *(none)*
       - Click **Submit**
       - You'll get an email when it's approved (or rejected — usually fine for utility templates)
- [ ] 11. Open `backend/.env` and fill in:
      ```
      WHATSAPP_PHONE_ID=...
      WHATSAPP_TOKEN=...
      WHATSAPP_VERIFY_TOKEN=swift-mocha-anchor-77
      ```

**Note:** The webhook URL we wire up on Day 5 will be `https://api.<yourdomain>/api/whatsapp/webhook`. We'll set this up after deploy.

### 3. Twilio Verify (OPTIONAL — only for production SMS OTP)

**Why:** For the production demo, you might want real OTPs to your sales agents' phones instead of console-fallback. Skip if console-fallback is fine for the demo.

**Cost:** $15 free trial = ~250–300 OTPs to Indian numbers; ~$0.05/OTP after.

- [ ] 1. https://www.twilio.com/try-twilio → Sign up
- [ ] 2. Verify your email + phone
- [ ] 3. Trial credit ($15) is auto-applied
- [ ] 4. From the dashboard, copy:
      - **Account SID** → `TWILIO_ACCOUNT_SID`
      - **Auth Token** (click to reveal) → `TWILIO_AUTH_TOKEN`
- [ ] 5. Go to **Verify → Services** → Create Service → Name: `Motorola Agents`
- [ ] 6. Copy the **Verify Service SID** (starts with `VA…`) → `TWILIO_VERIFY_SID`
- [ ] 7. In `backend/.env`:
      ```
      TWILIO_ACCOUNT_SID=AC...
      TWILIO_AUTH_TOKEN=...
      TWILIO_VERIFY_SID=VA...
      ```

**Indian alternative:** [MSG91](https://msg91.com) is cheaper for India-only (~₹0.20/OTP). Same pattern — different env vars; tell me if you want me to wire it instead.

---

## 🟦 DAY 5 — Deploy day (do these the morning of deploy day)

### 4. Vercel — frontend hosting

**Why:** Free, push-to-deploy. The Next.js app lives here.

**Cost:** Free for our scale.

- [ ] 1. https://vercel.com → "Start Deploying" → sign up with GitHub (use the same account that owns `Schbang-Labs/motorola-sales-training`)
- [ ] 2. After login, click **"Add New" → "Project"**
- [ ] 3. Import `Schbang-Labs/motorola-sales-training`
- [ ] 4. **Root directory:** click **"Edit"** → select `frontend`
- [ ] 5. Framework preset: **Next.js** (auto-detected)
- [ ] 6. Don't deploy yet — environment variables come on Day 5

### 5. AWS — backend, database, file storage

**Why:** EC2 runs the Node backend; RDS = managed Postgres; S3 = uploaded PDFs.

**Cost:**
- EC2 t3.small: ~$15/month (or free tier t2.micro for 1 year if you have a new AWS account)
- RDS db.t3.micro: ~$15/month (or free tier eligible)
- S3: pennies for our usage
- **Total ~$30/month, or $0 for the first year on free tier**

- [ ] 1. https://aws.amazon.com → **"Create an AWS Account"**
- [ ] 2. Add a credit card (no charge during free tier; you can set spending alerts)
- [ ] 3. Don't create resources yet — Day 5 instructions will walk through EC2 + RDS + S3 + IAM together.
- [ ] 4. Save your **root account email + password** somewhere safe.
- [ ] 5. Pick a region — recommend **`ap-south-1` (Mumbai)** for India latency.

### 6. Qdrant Cloud — production vector database

**Why:** In dev we run Qdrant in Docker locally. In prod we use Qdrant Cloud's free tier.

**Cost:** Free 1GB cluster — fits hundreds of modules easily.

- [ ] 1. https://cloud.qdrant.io → Sign up (Google/GitHub login)
- [ ] 2. Click **"+ Create"** → Free tier → region matching your AWS (Mumbai/Bombay if available, else Singapore)
- [ ] 3. Cluster name: `motorola-prod`
- [ ] 4. Copy the **cluster URL** → `QDRANT_URL` (prod env)
- [ ] 5. Click **"Access tokens"** → Create new → copy → `QDRANT_API_KEY` (prod env)

### 7. Sentry — error tracking (OPTIONAL but recommended)

**Why:** When the bot misbehaves in prod, you'll want stack traces.

**Cost:** Free tier covers small apps comfortably.

- [ ] 1. https://sentry.io → Sign up (GitHub login)
- [ ] 2. Create project → Platform: **Node.js (Express)**
- [ ] 3. Copy the **DSN** (looks like `https://abc@o123.ingest.sentry.io/456`)
- [ ] 4. Save as `SENTRY_DSN` for prod env

### 8. Domain (OPTIONAL — needed for HTTPS + cookie sharing)

**Why:** For the demo to be polished, we need `app.yourdomain.com` (Vercel) and `api.yourdomain.com` (EC2). Without a domain, Vercel gives you `*.vercel.app` and the API runs on EC2's raw IP — works but uglier and cookies need extra config.

**Cost:** $10–15/year for a `.com`.

- [ ] If you have a domain you can use, great
- [ ] Otherwise: https://www.namecheap.com or https://www.cloudflare.com/products/registrar/ → search → buy
- [ ] Tell me the domain on Day 5 and I'll wire DNS

---

## ✅ Confirmation message format

When you've done #1 (OpenAI), reply:

```
OpenAI key is in. Continue.
```

That's the only blocker for tomorrow. The rest can roll in over the next few days.

---

## 🔒 Reminder: never commit `.env`

`backend/.env` is in `.gitignore`. The keys you paste there stay on your machine. Only the placeholder `.env.example` (with empty values) is committed. If you ever accidentally push a `.env` with a real key:
1. Rotate the key immediately at the provider's dashboard
2. `git rm --cached backend/.env && git commit -m "remove leaked env"`
3. Force-push (or accept the secret is in history and rotate every credential)

---

*Tomorrow morning, hit me with **"OpenAI key is in"** and I'll start Step 7d.*
