# LLM Context Log

## 2026-05-06 — Q&A session (no code changes)

### Decisions Confirmed
1. **No AWS for demo** — entire stack runs on localhost via Docker Compose (Postgres, Qdrant, Redis) + npm run dev (backend + frontend). Day 5 deploy plan (EC2, RDS, S3, Vercel, Qdrant Cloud) is skipped for now.
2. **Qdrant usage clarified** — runs locally in Docker at `localhost:6333`. Used in 3 places:
   - Boot: `ensureCollection()` creates `motorola_kb` collection
   - Write: ingestion pipeline upserts text chunk vectors with module metadata
   - Read: `searchSimilar()` for RAG chat retrieval (Day 4 - not yet built)
3. **WhatsApp webhook** — only public-facing requirement; will use ngrok for demo.
4. **Context preserved** — full MVP plan, progress (Day 3 complete, Day 4 next), and codebase architecture understood.

## 2026-05-06 — Dev OTP visibility + setup.md rewrite + test flow

### Changes Made
1. **OTP visible on login page (dev mode only):**
   - `backend/src/utils/otp.ts` — `createAndSendOtp()` now returns `{ devCode }` in dev mode
   - `backend/src/modules/auth/auth.service.ts` — `requestUserOtp()` passes through the devCode
   - `backend/src/modules/auth/auth.controller.ts` — `requestOtp` returns `devCode` in JSON response when `NODE_ENV=development`
   - `frontend/src/app/login/page.tsx` — Agent OTP form captures `devCode` from response and shows a green "Dev Mode — Your OTP" banner with the 6-digit code on-screen
   - **Security:** devCode is never returned in production (double-guarded: otp.ts checks NODE_ENV + controller checks NODE_ENV)
2. **setup.md rewritten** — reflects actual state: OpenRouter/Docker/backend/frontend marked ✅ done; AWS/Vercel/domain marked as SKIPPED; WhatsApp + ngrok left as pending; added Quick Start section.
3. **test-flow.md created** — comprehensive manual test checklist covering admin flow (login, create user, create module, upload sources, generate sections, publish) and agent flow (OTP login with visible code, dashboard, sign out), plus edge cases and infrastructure checks.
4. **File upload fix** — `frontend/src/lib/api.ts` had a hardcoded `Content-Type: application/json` header that prevented `FormData` file uploads from working. Replaced with a request interceptor that only sets JSON content-type when the body is NOT `FormData`. File uploads now correctly send `multipart/form-data`.
5. **Generation prompt fix** — `backend/src/modules/training/generation.service.ts` system prompt was hardcoded as "senior Motorola product trainer" causing the LLM to generate generic Motorola content even when sources contained unrelated material. Updated to be source-grounded: prompt now emphasizes "CRITICAL: use ONLY the information in the source materials" and is less Motorola-specific so it works correctly for any module content.
