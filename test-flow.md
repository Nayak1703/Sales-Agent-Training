# 🧪 Manual Test Flow — Admin & Sales Agent

> **Prerequisites:** Docker services running (`docker compose up -d`), backend running (`npm run dev` in `backend/`), frontend running (`npm run dev` in `frontend/`).
> 
> **URLs:** Frontend → http://localhost:3000 · Backend → http://localhost:4000 · Qdrant → http://localhost:6333/dashboard

---

## Part 1: Admin Flow

### 1.1 — Admin Login
- [ ] Go to http://localhost:3000/login
- [ ] Click the **"Admin"** tab
- [ ] Enter:
  - Email: `admin@motorola.test`
  - Password: `ChangeMe!123`
- [ ] Click **"Sign in"**
- [ ] ✅ **Expected:** Redirected to `/admin` dashboard

### 1.2 — Create a Test User (Sales Agent)
- [ ] Click **"Users"** in the sidebar
- [ ] Click **"Add User"** button
- [ ] Fill in the form:
  - Name: `Test Agent`
  - Email: `agent@test.com`
  - Phone: `+919876543210` (or any valid E.164 number)
  - City: `Mumbai`
  - State: `Maharashtra`
  - Pincode: `400001`
  - Store ID: `STORE001`
  - Store Pincode: `400001`
- [ ] Click **"Create"**
- [ ] ✅ **Expected:** User appears in the table with status `ACTIVE`

### 1.3 — Create a Training Module
- [ ] Click **"Modules"** in the sidebar
- [ ] Click **"Create Module"** (or the + button)
- [ ] Fill in:
  - Title: `Edge 70 Pro — Nightography`
  - Product Name: `Motorola Edge 70 Pro`
  - Model Name: `Edge 70 Pro`
  - Category: `Smartphone Camera`
  - Description: `Training module covering the Nightography camera feature`
- [ ] Click **"Create"**
- [ ] ✅ **Expected:** Redirected to the module editor

### 1.4 — Upload Source Files
- [ ] You should be on the **Sources** tab of the module editor
- [ ] **Upload a PDF:**
  - Drag-drop or click to upload the Edge 70 Pro Nightography PDF
  - (Or any test PDF you have)
- [ ] ✅ **Expected:** File appears with status `pending` → `processing` → `processed` (auto-polls every 3s)
- [ ] **Paste some text** (click "Paste text"):
  - Paste some product info text, e.g.: `The Motorola Edge 70 Pro features a 50MP Sony LYTIA 710 sensor with advanced Nightography for exceptional low-light photography. Battery: 5000mAh with 68W TurboPower charging.`
- [ ] ✅ **Expected:** Text source appears and processes quickly
- [ ] **Verify in Qdrant:** Open http://localhost:6333/dashboard → Collection `motorola_kb` should show points/vectors

### 1.5 — Generate Sections (AI)
- [ ] Click the **"Sections"** tab
- [ ] In the Generate panel, optionally type an instruction like: `Include a section on handling Samsung S24 competitor comparisons`
- [ ] Click **"Generate"**
- [ ] ✅ **Expected:** 3–7 sections appear with titles, body text, and quiz questions (~10s wait)
- [ ] **Review the generated content:**
  - Expand a section to see the full body + quiz questions
  - MCQ questions should have the correct answer highlighted
  - Content should reference real specs from your uploaded source
- [ ] **Edit a section** (optional): Click a section title or body to inline-edit, verify Save works

### 1.6 — Publish the Module
- [ ] Click the **"Publish"** tab
- [ ] Review the readiness checklist:
  - ✅ At least 1 section exists
  - ✅ At least 1 question exists
  - ✅ At least 1 processed source exists
- [ ] Click **"Publish"**
- [ ] ✅ **Expected:** Status changes to "Published"

### 1.7 — Verify Module in List
- [ ] Go back to **Modules** in sidebar
- [ ] ✅ **Expected:** Module shows with "Published" badge
- [ ] Try the search bar — type part of the module name
- [ ] Try the status filter (All / Draft / Published)

---

## Part 2: Sales Agent Flow

### 2.1 — Agent Login (OTP)
- [ ] **Sign out** from admin (click your name/avatar → Sign out, or go to http://localhost:3000/login)
- [ ] Click the **"Sales Agent"** tab
- [ ] Enter the phone number you used when creating the test user: `+919876543210`
- [ ] Click **"Send OTP"**
- [ ] ✅ **Expected:** 
  - A green **"Dev Mode — Your OTP"** banner appears showing a 6-digit code
  - You do NOT need to check backend terminal logs
- [ ] Copy the OTP code shown on screen
- [ ] Enter the 6 digits in the code input
- [ ] Click **"Verify & sign in"**
- [ ] ✅ **Expected:** Redirected to `/agent` dashboard showing "You're signed in"

### 2.2 — Agent Dashboard (placeholder)
- [ ] ✅ **Expected:** See a card confirming sign-in with user ID
- [ ] Note: The full agent training reader (modules list, section reader, quizzes) is being built as part of Day 4. For now, verify the auth flow works end-to-end.

### 2.3 — Agent Sign Out
- [ ] Click **"Sign out"**
- [ ] ✅ **Expected:** Redirected back to login page

---

## Part 3: Admin — User Management

### 3.1 — Close an Agent Account
- [ ] Log back in as admin
- [ ] Go to **Users**
- [ ] Find the test agent → click the **Close** action
- [ ] ✅ **Expected:** User status changes to `CLOSED`

### 3.2 — Verify Closed User Can't Login
- [ ] Sign out from admin
- [ ] Try to login as the closed agent (Sales Agent tab → same phone)
- [ ] ✅ **Expected:** Error message: "Account is closed" (or similar)

### 3.3 — Reopen the Account
- [ ] Log back in as admin
- [ ] Go to **Users** → find the closed agent
- [ ] Click **Reopen**
- [ ] ✅ **Expected:** Status changes back to `ACTIVE`
- [ ] Verify agent can login again

---

## Part 4: Edge Cases & Error Handling

### 4.1 — Invalid Admin Login
- [ ] Try wrong email → ✅ "Invalid credentials"
- [ ] Try wrong password → ✅ "Invalid credentials"

### 4.2 — Unregistered Phone
- [ ] Agent tab → enter a phone NOT in the system (e.g. `+911111111111`)
- [ ] Click Send OTP
- [ ] ✅ **Expected:** "This phone is not registered. Ask your admin to add you."

### 4.3 — Wrong OTP
- [ ] Request OTP for valid phone
- [ ] Enter wrong code (e.g. `000000`)
- [ ] ✅ **Expected:** "Invalid or expired OTP"

### 4.4 — Module Without Sources
- [ ] Create a new module, go to Sections tab
- [ ] ✅ **Expected:** Generate button is disabled (needs at least 1 processed source)

### 4.5 — Unpublish a Module
- [ ] Open the published module → Publish tab
- [ ] Click Unpublish
- [ ] ✅ **Expected:** Module status changes to Draft

### 4.6 — Delete a Source
- [ ] Open a module → Sources tab
- [ ] Delete a source
- [ ] ✅ **Expected:** Source removed, vectors cleaned from Qdrant

### 4.7 — Delete a Module
- [ ] Open a module → Overview tab → Danger zone
- [ ] Delete the module (two-step confirm)
- [ ] ✅ **Expected:** Module deleted, redirected to module list

---

## Part 5: Infrastructure Checks

### 5.1 — Health Check
- [ ] Open http://localhost:4000/health
- [ ] ✅ **Expected:** `200 OK` with Postgres + Redis + Qdrant all healthy

### 5.2 — Qdrant Dashboard
- [ ] Open http://localhost:6333/dashboard
- [ ] Click on `motorola_kb` collection
- [ ] ✅ **Expected:** Points (vectors) visible with payload data (moduleId, productName, text, etc.)

### 5.3 — Backend Logs
- [ ] Check the backend terminal for structured pino logs
- [ ] ✅ **Expected:** Request logs, ingestion logs, OTP logs all visible

---

## ✅ Test Summary

| Area | Tests | What it proves |
|---|---|---|
| Admin auth | Login, wrong creds | Email/password + JWT cookie auth works |
| Agent auth | OTP request, verify, wrong code, unregistered | Phone OTP + Redis works, dev OTP visible on-screen |
| User mgmt | Create, close, reopen | Full user lifecycle |
| Modules | Create, upload, generate, edit, publish, unpublish, delete | Complete module wizard flow |
| Ingestion | File upload, text paste, Qdrant vectors | Full AI pipeline (extract → chunk → embed → store) |
| AI generation | Generate sections from sources | LLM integration works |
| Infrastructure | Health check, Qdrant dashboard | All services connected |
