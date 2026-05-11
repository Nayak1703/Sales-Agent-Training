# Local Dev Against Prod Data

This setup runs the **backend and frontend on your laptop** but points them at the **production Postgres, Redis, and Qdrant** living on the Motorola EC2. Any change you make locally (admin actions, ingestion, user edits) affects real prod data.

> ⚠️ **There is no safety net.** A bad migration, a wrong `DELETE`, or a `prisma db push --force-reset` will wipe prod. Treat your local backend as if it were prod.

---

## How it works (one-paragraph version)

The prod data services live on an EC2 inside AWS — Postgres is in a private VPC, Redis and Qdrant are on an internal docker overlay network. None of them are reachable from your laptop directly. We open an **SSH tunnel** from your laptop to the EC2, which forwards three local ports through the SSH connection. On the EC2 side, two tiny helper containers (`redis-bridge`, `qdrant-bridge`) translate from the EC2's loopback into the docker overlay network. Your backend connects to `localhost` ports and the tunnel makes the rest invisible.

```
laptop:55432 ──SSH──> EC2 ──────────────────────────────────────> RDS Postgres
laptop:16379 ──SSH──> EC2 loopback:6379 ──> redis-bridge ───────> Redis (overlay)
laptop:16333 ──SSH──> EC2 loopback:6333 ──> qdrant-bridge ──────> Qdrant (overlay)
```

---

## Prerequisites (one-time)

These are already done — listed here so you can recover state if anything is lost:

- [x] SSH key at `C:\Users\yash-nayak\Downloads\motorola-key.pem`
- [x] `redis-bridge` container running on EC2 (`docker run -d --restart unless-stopped --name redis-bridge --network dokploy-network -p 127.0.0.1:6379:6379 alpine/socat tcp-listen:6379,reuseaddr,fork tcp:motorolaapp-motorolaredis-gwvpbn:6379`)
- [x] `qdrant-bridge` container running on EC2 (`docker run -d --restart unless-stopped --name qdrant-bridge --network dokploy-network -p 127.0.0.1:6333:6333 alpine/socat tcp-listen:6333,reuseaddr,fork tcp:app-navigate-virtual-array-efhmuu:6333`)
- [x] `backend/.env` points at tunneled localhost ports (see below)

If a bridge container is missing (e.g. someone ran `docker prune` on the EC2), re-run the matching `docker run` from above. They survive normal EC2 reboots.

---

## Daily workflow

### 1. Open a dedicated PowerShell window for the tunnel

```powershell
ssh -i C:\Users\yash-nayak\Downloads\motorola-key.pem -N `
  -L 55432:second-brain.crgygeose77d.ap-south-1.rds.amazonaws.com:5432 `
  -L 16379:127.0.0.1:6379 `
  -L 16333:127.0.0.1:6333 `
  -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes `
  ubuntu@3.111.168.101
```

**Leave this window open.** It looks like nothing is happening — that's healthy. The tunnel runs silently until you close it.

### 2. Start the backend (separate terminal)

```powershell
cd D:\schbang\motorola\backend
npm run dev
```

Expected log lines:
```
INFO: backend listening on http://localhost:4000
INFO: redis ready
INFO: qdrant collection ready
```

If you see `ECONNREFUSED` for any of those, jump to [Troubleshooting](#troubleshooting).

### 3. Start the frontend (separate terminal)

```powershell
cd D:\schbang\motorola\frontend
npm run dev
```

Open http://localhost:3000.

### 4. When you're done

- `Ctrl+C` the frontend
- `Ctrl+C` the backend
- `Ctrl+C` the SSH tunnel window (or just close it)

---

## Verifying the tunnel is alive

In any PowerShell window:

```powershell
netstat -ano | findstr "55432 16379 16333"
```

You should see three `LISTENING` lines. Fewer = tunnel partially or fully dropped — restart it.

---

## Accessing the prod Qdrant dashboard

While the tunnel is up, open: **http://localhost:16333/dashboard**

(Not the docker hostname — that doesn't resolve from your browser.)

---

## Environment values that depend on this setup

`backend/.env` — the keys that talk through the tunnel:

```
DATABASE_URL=postgresql://motorola:WAschbang1234@localhost:55432/motorola?sslmode=require
REDIS_URL=redis://default:4v5enwr4xfsmh3oq@localhost:16379
QDRANT_URL=http://localhost:16333
```

`frontend/.env.local` — points at the **local** backend, not the deployed one:

```
NEXT_PUBLIC_API_URL=http://localhost:4000
```

(If you ever want the local frontend to hit the deployed backend instead, change this to `https://motorola-api.schbanglabs.com` — but then your local backend is unused.)

---

## Known caveats

- **File uploads are not shared.** If you ingest a PDF locally, the file is written to `backend/uploads/` on your laptop. The DB row references that file, but prod (and other devs) won't be able to render it. Don't ingest PDFs locally unless you accept this.
- **Tunnel = single point of failure.** If your laptop sleeps, the WiFi drops for more than ~30s, or the SSH server times you out, the tunnel dies and the backend immediately starts erroring. Restart the tunnel.
- **Prod is shared.** Every dev pointing local-against-prod sees the same data. Coordinate on destructive operations.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `npm run dev` logs `ECONNREFUSED 127.0.0.1:55432/16379/16333` | Tunnel isn't running or dropped | Restart the SSH command from step 1 |
| Tunnel exits immediately with `bind: Address already in use` | Another process is on 55432/16379/16333 (often a previous tunnel) | `taskkill /IM ssh.exe /F` then restart |
| Tunnel exits with `Permission denied (publickey)` | SSH key path wrong or key permissions broken | Verify path; on Windows run `icacls C:\Users\yash-nayak\Downloads\motorola-key.pem /inheritance:r /grant:r "%USERNAME%:R"` |
| Backend logs `redis ready` but commands hang | `redis-bridge` container died | SSH to EC2, `docker ps --filter name=redis-bridge` — if missing, re-run the prereq command |
| Qdrant dashboard at `localhost:16333` shows `0 points` for `motorola_kb` | No embeddings have been ingested in prod yet | Expected if you haven't run ingestion in the prod UI |
| `prisma migrate status` says "Database schema out of sync" | Local Prisma migrations diverged from prod RDS | Coordinate — do not auto-resolve; check `git log prisma/migrations` |

---

## Returning to fully-local dev

If you ever want to go back to local docker for everything:

1. Stop the SSH tunnel.
2. Revert `backend/.env`:
   - `DATABASE_URL=postgresql://moto:moto@localhost:55432/moto`
   - `REDIS_URL=redis://localhost:6379`
   - `QDRANT_URL=http://localhost:6333`
3. `docker compose --profile app up -d postgres qdrant redis` (or without the profile flag — these three are in the default profile).
4. `cd backend && npx prisma migrate deploy` to recreate the schema in local Postgres.
