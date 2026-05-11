# Motorola Sales Training — Dokploy Deploy Plan

**Target architecture.** Existing Dokploy server stays as the control plane only. A brand-new EC2 is launched specifically for this project and registered with Dokploy as a *Remote Server* over SSH. All Motorola-related containers (Traefik, Redis, Qdrant, backend API) run on the new EC2. Postgres stays on the existing `second-brain` AWS RDS instance.

**Time budget.** ~2 hours end-to-end if you follow the steps in order.

**Cost.** ~₹1,500/month for the new t3.small EC2. Everything else reuses what you already pay for (RDS + Dokploy server + Vercel + the OpenRouter API key).

---

## Table of Contents

1. [Goals and Constraints](#1-goals-and-constraints)
2. [Final Architecture](#2-final-architecture)
3. [Prerequisites](#3-prerequisites)
4. [Phase 1 — Launch a dedicated EC2 for Motorola](#phase-1--launch-a-dedicated-ec2-for-motorola)
5. [Phase 2 — Install Docker on the new EC2](#phase-2--install-docker-on-the-new-ec2)
6. [Phase 3 — Register the new EC2 with Dokploy (Remote Server)](#phase-3--register-the-new-ec2-with-dokploy-remote-server)
7. [Phase 4 — Create the Motorola project in Dokploy](#phase-4--create-the-motorola-project-in-dokploy)
8. [Phase 5 — Deploy project-specific Traefik](#phase-5--deploy-project-specific-traefik)
9. [Phase 6 — Deploy Redis](#phase-6--deploy-redis)
10. [Phase 7 — Deploy Qdrant](#phase-7--deploy-qdrant)
11. [Phase 8 — Grant the new EC2 access to second-brain RDS](#phase-8--grant-the-new-ec2-access-to-second-brain-rds)
12. [Phase 9 — Create the motorola database and user inside RDS](#phase-9--create-the-motorola-database-and-user-inside-rds)
13. [Phase 10 — Deploy the backend application](#phase-10--deploy-the-backend-application)
14. [Phase 11 — DNS for motorola-api.schbanglabs.com](#phase-11--dns-for-motorola-apischbanglabscom)
15. [Phase 12 — Frontend on Vercel](#phase-12--frontend-on-vercel)
16. [Phase 13 — Migrate existing local data](#phase-13--migrate-existing-local-data)
17. [Phase 14 — Full-stack verification](#phase-14--full-stack-verification)
18. [Phase 15 — Day-2 operations](#phase-15--day-2-operations)
19. [Troubleshooting](#19-troubleshooting)
20. [Appendix A — Full environment variable reference](#appendix-a--full-environment-variable-reference)
21. [Appendix B — Why each component exists](#appendix-b--why-each-component-exists)

---

## 1. Goals and Constraints

**Goals**
- Production-quality, HTTPS-secured deploy of the Motorola backend on its own isolated EC2 host.
- Centralised management through the existing Dokploy server (no duplication of admin UIs).
- Reuse the existing `second-brain` AWS RDS instance for Postgres (no extra DB cost).
- Stand up new containers for Redis, Qdrant, and Traefik dedicated to this project.
- Persist uploaded PDFs on a Dokploy-managed volume.
- Keep the Next.js frontend on Vercel.

**Constraints**
- Dokploy server (`dokploy.schbanglabs.com`, `13.200.137.130`) is already running. It must remain stable; we do not touch its configuration.
- `second-brain` RDS hosts other production apps — we share the instance but isolate via a separate database and a separate Postgres user that only has access to its own database.
- Only ~10 concurrent users (sales-floor staff). No need for HA, read replicas, autoscaling.

---

## 2. Final Architecture

```
                                ┌─────────────────────────────────────────┐
                                │ Existing Dokploy server (EC2 #1)        │
                                │ dokploy.schbanglabs.com                 │
                                │ 13.200.137.130                          │
                                │                                         │
                                │ - Dokploy UI / control plane            │
                                │ - SSH client (talks to remote servers)  │
                                │ - Built-in Traefik for OTHER projects   │
                                └────────────────┬────────────────────────┘
                                                 │ SSH (port 22)
                                                 ▼
                                ┌─────────────────────────────────────────┐
                                │ NEW Motorola EC2 (EC2 #2)               │
                                │ private IP only initially;              │
                                │ DNS: motorola-api.schbanglabs.com       │
                                │                                         │
                                │ ┌─────────────────────────────────────┐ │
                                │ │ Docker daemon (managed by Dokploy)  │ │
                                │ │                                     │ │
                                │ │  ┌─────────┐  ┌──────────┐          │ │
                                │ │  │ Traefik │  │ Backend  │          │ │
                                │ │  │ (this   │◄─┤  API     │          │ │
                                │ │  │ project)│  │container │          │ │
                                │ │  └────┬────┘  └────┬─────┘          │ │
                                │ │       │            │                │ │
                                │ │       │     ┌──────┴──┐   ┌───────┐ │ │
                                │ │       │     │  Redis  │   │Qdrant │ │ │
                                │ │       │     │container│   │contain│ │ │
                                │ │       │     └─────────┘   └───────┘ │ │
                                │ │       │                              │ │
                                │ │       │                ┌────────────┐│ │
                                │ │       │                │ /uploads   ││ │
                                │ │       │                │ (Dokploy   ││ │
                                │ │       │                │  volume)   ││ │
                                │ │       │                └────────────┘│ │
                                │ └───────┼──────────────────────────────┘ │
                                │         │                                │
                                │  80/443 │                                │
                                │         ▼                                │
                                └─────────┼────────────────────────────────┘
                                          │ HTTPS
                                          ▼
                                  ┌─────────────────────────┐
                                  │ public internet          │
                                  └─────────────────────────┘
                                          ▲
                                          │ HTTPS
                                          │
                                  ┌───────┴───────────────────┐
                                  │ Vercel (Next.js frontend) │
                                  │ motorola-app.schbanglabs.com │
                                  └───────────────────────────┘

External:
   - AWS RDS  : second-brain  (Postgres, private VPC, in same SG as new EC2)
   - OpenRouter (LLM API, HTTPS)
   - GitHub   : source of truth for both backend and frontend deploys
```

**Why a separate Traefik for this project?** Dokploy's main Traefik on the control-plane server already routes traffic for your existing apps. Each *remote* server in Dokploy needs its own Traefik to handle ingress on that machine — Dokploy installs and manages it. You'll see Traefik as a system service in the Dokploy UI once the remote server is registered; you don't write any Traefik YAML by hand.

---

## 3. Prerequisites

Confirm each item before starting Phase 1. Tick them off as you go.

| Item | Status check | Action if missing |
|---|---|---|
| AWS account, region `ap-south-1`, billing enabled | Console top-right shows your account and "Mumbai" | — |
| Existing Dokploy admin access | You can log into `https://dokploy.schbanglabs.com` and create projects | Restore admin login first |
| Existing `second-brain` RDS reachable | Visible in RDS console, status Available, engine PostgreSQL 17.4 | Already confirmed |
| Domain `schbanglabs.com` DNS controllable | You (or someone reachable) can add A/CNAME records | Get DNS admin access |
| OpenRouter API key | Starts with `sk-or-v1-...` | Get one at openrouter.ai → Keys |
| GitHub access to `Schbang-Labs/motorola-sales-training` | You can push to `main` and Dokploy can read | Add deploy key or PAT if Dokploy needs it (covered in Phase 10) |
| Vercel paid account | You can create projects | — |
| Laptop tools: Git, SSH, PowerShell (and optional: AWS CLI, psql) | `git --version`, `ssh -V` print versions in PowerShell | Install missing ones |
| `deploy-notes.txt` on Desktop | Created in earlier step | If missing: open Notepad, paste the skeleton from previous instructions, save to Desktop |

---

## Phase 1 — Launch a dedicated EC2 for Motorola

We launch a fresh EC2 in the **same VPC** as `second-brain` RDS. Doing it this way means private RDS access works through the existing security group's self-referencing rule. No public RDS exposure, no IP allowlisting.

### 1.1 Open the EC2 console

1. AWS Console top search bar → type **EC2** → open.
2. Top-right region → confirm **Asia Pacific (Mumbai) ap-south-1**.
3. Orange **Launch instance** button.

### 1.2 Fill in the launch form

| Field | Value | Notes |
|---|---|---|
| **Name** | `motorola-app` | Shown in EC2 list |
| **AMI** | Ubuntu Server 22.04 LTS (HVM), SSD, 64-bit (x86) | Pick the latest 22.04 image |
| **Architecture** | 64-bit (x86) | |
| **Instance type** | `t3.small` (2 vCPU, 2 GiB RAM) | Adequate for 10 users + Tesseract OCR. Upgrade later if needed. |
| **Key pair** | **Create new key pair** | Name: `motorola-key`. Type: RSA. Format: `.pem`. Download to `C:\Users\<you>\.ssh\motorola-key.pem`. |
| **Network settings → VPC** | The **same VPC** that `second-brain` uses (`vpc-075ef3a849af234c9` based on your earlier screenshots) | Check this carefully. Different VPC means no private RDS access. |
| **Subnet** | Any **public subnet** in the same VPC | The EC2 needs a public IP so Dokploy SSH and Internet egress work. |
| **Auto-assign public IP** | **Enable** | |
| **Firewall (security group)** | **Create new** → name it `motorola-app-sg` → see rules below | We'll edit this SG further in 1.3 |
| **Storage** | 30 GiB gp3 | Enough for Docker images + uploads volume. Autoscaling is not an EC2 feature, but you can grow this later via Modify Volume. |
| **Advanced → IAM instance profile** | Leave empty | Not needed — this EC2 won't talk to S3 etc. directly. |
| **Advanced → Detailed CloudWatch monitoring** | Enable | ~₹100/mo, gives 1-minute granularity for alerts. Optional. |

**Initial inbound rules for `motorola-app-sg`** (you set these in the "Create security group" flyout while launching):

| Type | Protocol | Port | Source | Purpose |
|---|---|---|---|---|
| HTTP | TCP | 80 | 0.0.0.0/0 | Traefik (HTTP, will redirect to HTTPS) |
| HTTPS | TCP | 443 | 0.0.0.0/0 | Traefik (HTTPS terminating point) |
| SSH | TCP | 22 | `13.200.137.130/32` AND your office IP | Dokploy server SSH + your direct SSH for break-glass |

> ✏️ Use the "Add rule" button twice to get two SSH rules (one for Dokploy server, one for your laptop). Source format `13.200.137.130/32` means "only this single IP".

Click **Launch instance** at the bottom right.

### 1.3 Add the second SG so RDS becomes reachable

After the EC2 is created (status "Running" + 2/2 checks passed, takes ~2 min):

1. In the EC2 list, click the new `motorola-app` instance.
2. **Actions → Security → Change security groups**.
3. In **Associated security groups**, click **Add security group** → search for and select `default (sg-0cf20bfbb1bd6b9d1)` — the same SG `second-brain` is in.
4. **Save**.

Now the EC2 belongs to **both** SGs:
- `motorola-app-sg` → exposes 80/443/22 to the right sources.
- `default` → inherits the "All traffic from self" rule, so it can reach `second-brain` on 5432 over the VPC's private network.

### 1.4 Note the public IP and write it down

EC2 → click `motorola-app` → details panel → **Public IPv4 address** (looks like `13.x.x.x`).

In `deploy-notes.txt`:
```
MOTOROLA_EC2_IP=13.x.x.x
```

### 1.5 First SSH from your laptop (sanity check)

PowerShell on your laptop:

```powershell
icacls $env:USERPROFILE\.ssh\motorola-key.pem /inheritance:r /grant:r "${env:USERNAME}:R"
ssh -i $env:USERPROFILE\.ssh\motorola-key.pem ubuntu@<MOTOROLA_EC2_IP>
```

The first `icacls` line is Windows's equivalent of `chmod 400` — locks the key down so SSH will accept it.

When prompted "yes/no" type **yes**. You should land in `ubuntu@ip-172-...$`. Run `whoami` (prints `ubuntu`) to confirm. Type `exit` to leave.

---

## Phase 2 — Install Docker on the new EC2

Dokploy needs Docker installed on the remote server before it can run anything there.

SSH back into the EC2:

```powershell
ssh -i $env:USERPROFILE\.ssh\motorola-key.pem ubuntu@<MOTOROLA_EC2_IP>
```

Paste this whole block:

```bash
# System updates
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg lsb-release

# Docker's official APT repo
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# Install Docker Engine + Compose plugin
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Let the ubuntu user run docker without sudo
sudo usermod -aG docker ubuntu

# Make sure docker starts on boot
sudo systemctl enable --now docker

# Log out so the group change takes effect
exit
```

SSH back in and verify:

```bash
ssh -i $env:USERPROFILE\.ssh\motorola-key.pem ubuntu@<MOTOROLA_EC2_IP>

docker --version          # Docker version 27.x or similar
docker compose version    # Docker Compose version v2.x
docker ps                 # empty list, no errors
```

---

## Phase 3 — Register the new EC2 with Dokploy (Remote Server)

### 3.1 Get Dokploy's public SSH key

1. In your browser open `https://dokploy.schbanglabs.com` and log in.
2. Left sidebar → **Servers** (sometimes labelled "Remote Servers" depending on Dokploy version).
3. Click **Add Server** → choose **Remote (SSH)**.
4. Dokploy shows / generates an **SSH public key** at the top of the form. Copy the entire string starting with `ssh-ed25519 ...` or `ssh-rsa ...`.

### 3.2 Authorise that key on the new EC2

SSH into the new EC2:

```bash
ssh -i $env:USERPROFILE\.ssh\motorola-key.pem ubuntu@<MOTOROLA_EC2_IP>

# Make sure ~/.ssh exists with the right permissions
mkdir -p ~/.ssh
chmod 700 ~/.ssh

# Append Dokploy's public key
echo "PASTE_THE_DOKPLOY_PUBLIC_KEY_HERE" >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

Replace `PASTE_THE_DOKPLOY_PUBLIC_KEY_HERE` literally with what you copied from Dokploy — keep the whole line on one line.

### 3.3 Fill the Dokploy form

Back in Dokploy → the "Add Server" form:

| Field | Value |
|---|---|
| **Name** | `motorola-app` |
| **IP / Hostname** | `<MOTOROLA_EC2_IP>` (the public IP from Phase 1.4) |
| **Port** | `22` |
| **User** | `ubuntu` |
| **Authentication method** | SSH key (already configured above) |

Click **Test Connection**. You should see a green "connected" badge. If it fails, see Troubleshooting → "Dokploy can't SSH to the remote".

Click **Save**.

### 3.4 Let Dokploy provision Traefik on the remote

Dokploy detects this is a fresh remote and prompts you to install its agent / system Traefik on the server. Click **Install Server Dependencies** (or "Setup Server"). It will SSH in and install:

- Traefik (project-routing reverse proxy for this server)
- Necessary Docker networks
- A few small helper containers

Wait ~2 min until the status flips to **Active / Healthy**.

Verify from the EC2 shell:

```bash
docker ps
```

You should see `dokploy-traefik` (or similarly named) running on ports 80 and 443.

---

## Phase 4 — Create the Motorola project in Dokploy

1. Dokploy left sidebar → **Projects** → **Create Project**.
2. Name: `motorola-sales`.
3. **Server**: from the dropdown pick `motorola-app` (the remote you just added).
4. Save.

From here, every service you create inside this project will be scheduled on the new EC2 by default.

---

## Phase 5 — Deploy project-specific Traefik

> **Note.** Dokploy auto-installed a system Traefik in Phase 3.4. For most projects that's enough — you just attach an `Application` to a domain and it works. The "project-specific Traefik" pattern is for when you want full control over the Traefik config (custom middleware, separate cert resolver, separate access logs, etc.).

If you only need basic HTTPS routing, **skip this phase** and rely on the system Traefik installed in Phase 3.4 — Dokploy will route to your backend automatically when you attach a domain in Phase 10. If you need an isolated Traefik per the brief:

### 5.1 Add Traefik as a Compose service in this project

1. Inside the `motorola-sales` project → **Create Service** → **Docker Compose**.
2. Name: `traefik-motorola`.
3. Paste the compose YAML:

```yaml
services:
  traefik:
    image: traefik:v3.1
    container_name: traefik-motorola
    restart: unless-stopped
    command:
      - --api.dashboard=true
      - --providers.docker=true
      - --providers.docker.exposedbydefault=false
      - --entrypoints.web.address=:80
      - --entrypoints.websecure.address=:443
      - --certificatesresolvers.le.acme.email=admin@schbanglabs.com
      - --certificatesresolvers.le.acme.storage=/letsencrypt/acme.json
      - --certificatesresolvers.le.acme.tlschallenge=true
      # HTTP -> HTTPS redirect
      - --entrypoints.web.http.redirections.entrypoint.to=websecure
      - --entrypoints.web.http.redirections.entrypoint.scheme=https
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
      - traefik-letsencrypt:/letsencrypt
    networks:
      - dokploy-network

volumes:
  traefik-letsencrypt:

networks:
  dokploy-network:
    external: true
```

> ⚠️ If the system Traefik installed in Phase 3.4 is already binding 80 and 443, this project Traefik will fail to start. You must either (a) **stop the system Traefik first** (Dokploy → Servers → motorola-app → Disable Traefik) or (b) skip this phase. Running two Traefiks on the same host listening on the same ports is impossible.

4. **Deploy**. Wait for status → Running.

### 5.2 Verify

From the EC2 shell:

```bash
docker ps | grep traefik
curl -I http://localhost
# should respond with a redirect to https
```

---

## Phase 6 — Deploy Redis

1. `motorola-sales` project → **Create Service** → **Database** → **Redis**.
2. Settings:
   - **Name**: `motorola-redis`
   - **Image / Version**: `redis:7-alpine`
   - **Password**: leave empty (we'll reach it only over the internal Docker network)
   - **Persistent storage**: enable, default size (1 GB is plenty for OTPs + BullMQ)
3. **Deploy**.

When status flips to Running, Dokploy shows the **internal connection URL** on the service page — something like `redis://motorola-redis:6379` (Docker DNS hostname).

Copy this into `deploy-notes.txt`:
```
REDIS_URL=redis://motorola-redis:6379
```

---

## Phase 7 — Deploy Qdrant

1. `motorola-sales` project → **Create Service** → **Application** (Qdrant isn't a built-in Database template in Dokploy; we use a generic Docker container).

   Alternatively: **Create Service → Docker Compose** and paste:

```yaml
services:
  qdrant:
    image: qdrant/qdrant:v1.11.0
    container_name: motorola-qdrant
    restart: unless-stopped
    volumes:
      - qdrant-data:/qdrant/storage
    networks:
      - dokploy-network
    # No ports section — only the backend in the same network needs to reach it.

volumes:
  qdrant-data:

networks:
  dokploy-network:
    external: true
```

2. Name the service `motorola-qdrant`.
3. **Deploy**.

When Running, the internal URL is:

```
QDRANT_URL=http://motorola-qdrant:6333
QDRANT_API_KEY=                            # empty — we don't expose Qdrant externally so no auth needed
QDRANT_COLLECTION=motorola_kb
```

> Security note: because Qdrant is on the internal `dokploy-network` only and never gets a public port, it doesn't need an API key. If you ever expose it publicly, immediately set the `QDRANT__SERVICE__API_KEY` env var.

Add the three lines above to `deploy-notes.txt`.

---

## Phase 8 — Grant the new EC2 access to second-brain RDS

You already partly did this in Phase 1.3 by attaching the `default` SG to the new EC2. Verify and tighten:

1. EC2 → click `motorola-app` → confirm both SGs (`motorola-app-sg` and `default (sg-0cf20bfbb1bd6b9d1)`) are attached.
2. VPC → Security Groups → click `default (sg-0cf20bfbb1bd6b9d1)`.
3. Inbound rules — confirm rule **"All traffic, source: self (sg-0cf20bfbb1bd6b9d1)"** still exists. This is what lets the new EC2 reach RDS over 5432 privately.
4. **Cleanup (optional but recommended)**: delete the `0.0.0.0/0` inbound rules on ports 5432 and 3306. They are dead because RDS isn't publicly accessible, but they would become live exposures if anyone ever flipped public access on. Click each rule's **Delete** button → **Save rules**.

Test connectivity from the new EC2:

```bash
ssh -i $env:USERPROFILE\.ssh\motorola-key.pem ubuntu@<MOTOROLA_EC2_IP>

# Install a tiny client to test connectivity
sudo apt-get install -y postgresql-client

# Should print a "psql" prompt or "password authentication failed"; either confirms reachability
psql "postgresql://postgres:WRONG@second-brain.<your-endpoint>.ap-south-1.rds.amazonaws.com:5432/postgres" -c '\l'
```

If the command sits silently for ~10 sec and then says `connection timed out` — the SG fix didn't take. Re-check 1.3.

---

## Phase 9 — Create the motorola database and user inside RDS

We're sharing one Postgres instance across multiple apps. We isolate `motorola` from `third_brain` (or whatever your other DB is named) with a separate database and a separate role.

From the new EC2 (or any host that can reach RDS):

```bash
# Connect as the master 'postgres' user
psql "postgresql://postgres:<RDS_MASTER_PASSWORD>@second-brain.<endpoint>.ap-south-1.rds.amazonaws.com:5432/postgres?sslmode=require"
```

At the `postgres=>` prompt:

```sql
-- 1. New role for this app, with its own password
CREATE USER motorola WITH PASSWORD '<pick-a-strong-password>';

-- 2. New database owned by that role
CREATE DATABASE motorola OWNER motorola;

-- 3. Lock down the new DB from PUBLIC role (defence in depth)
REVOKE ALL ON DATABASE motorola FROM PUBLIC;
GRANT ALL PRIVILEGES ON DATABASE motorola TO motorola;

-- 4. Prevent motorola role from connecting to other DBs on the instance
REVOKE CONNECT ON DATABASE postgres FROM motorola;
-- Repeat for every other database on this instance:
-- REVOKE CONNECT ON DATABASE third_brain FROM motorola;
-- Get the list with \l
\l

\q
```

**Verify isolation** by attempting to connect as `motorola` to a DB it shouldn't access:

```bash
psql "postgresql://motorola:<password>@second-brain.<endpoint>.ap-south-1.rds.amazonaws.com:5432/third_brain?sslmode=require"
# Expected: ERROR: permission denied for database "third_brain"
```

Good — confirms the new role can't snoop on the existing app.

Final connection string for the backend, save to `deploy-notes.txt`:

```
DATABASE_URL=postgresql://motorola:<password>@second-brain.<endpoint>.ap-south-1.rds.amazonaws.com:5432/motorola?sslmode=require
```

The `?sslmode=require` is mandatory because RDS rejects plaintext connections.

---

## Phase 10 — Deploy the backend application

### 10.1 Verify the production Dockerfile is committed

The Dockerfile that ships with the repo is now a **multi-stage production build**. It:

1. Installs all deps + dev deps in a build stage
2. Runs `prisma generate` and `npm run build` (TypeScript → JavaScript)
3. Copies only the compiled output, the Prisma client, and the schema into a slim runtime image
4. On container start: runs `npx prisma migrate deploy` (applies any pending migrations to RDS) then `node dist/server.js`

Full file: see [Appendix B](#appendix-b--why-each-component-exists).

Commit and push if not already done:
```powershell
cd D:\schbang\motorola
git status
git add backend/Dockerfile
git commit -m "feat(docker): production multi-stage Dockerfile for Dokploy"
git push origin main
```

### 10.2 Create the Application service in Dokploy

1. `motorola-sales` project → **Create Service** → **Application**.
2. Name: `motorola-backend`.
3. **Source provider**: GitHub (sign in if Dokploy hasn't already).
4. **Repository**: `Schbang-Labs/motorola-sales-training`
5. **Branch**: `main`
6. **Build Path / Root Directory**: `backend`
7. **Build type**: Dockerfile
8. **Dockerfile path**: `Dockerfile` (relative to the build root above)

### 10.3 Set environment variables

Application → **Environment** tab → paste each line (filling in the placeholders from `deploy-notes.txt`):

```
NODE_ENV=production
PORT=4000

FRONTEND_ORIGIN=https://motorola-app.schbanglabs.com
COOKIE_DOMAIN=.schbanglabs.com

DATABASE_URL=postgresql://motorola:<password>@second-brain.<endpoint>.ap-south-1.rds.amazonaws.com:5432/motorola?sslmode=require

JWT_SECRET=<a 64-char random hex string — see below>
JWT_EXPIRES_IN=24h

OPENROUTER_API_KEY=sk-or-v1-...

QDRANT_URL=http://motorola-qdrant:6333
QDRANT_API_KEY=
QDRANT_COLLECTION=motorola_kb

REDIS_URL=redis://motorola-redis:6379

RETRIEVAL_MIN_TOP_SCORE=0.40
RETRIEVAL_MIN_CHUNKS=2
RETRIEVAL_CHUNK_THRESHOLD=0.30
RATE_LIMIT_PER_MINUTE=20

ADMIN_SEED_EMAIL=admin@schbanglabs.com
ADMIN_SEED_PASSWORD=<pick-an-admin-password>

UPLOAD_DIR=/app/uploads

# WhatsApp (optional — fill if you wire WhatsApp later)
WHATSAPP_PHONE_ID=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=<random hex string, 32 chars>
```

Generate `JWT_SECRET` and `WHATSAPP_VERIFY_TOKEN` from PowerShell:
```powershell
[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")    # 64-char hex-like
```
or in Git Bash:
```bash
openssl rand -hex 32
```

**S3 / AWS keys**: deliberately omitted. The backend will detect `S3_BUCKET` is missing and fall back to writing to `UPLOAD_DIR=/app/uploads` (Dokploy volume) automatically.

### 10.4 Configure the persistent uploads volume

Application → **Volumes** tab → **Add Volume**:

| Field | Value |
|---|---|
| Type | Volume (Docker named volume managed by Dokploy) |
| Name | `motorola-uploads` |
| Mount Path | `/app/uploads` |

Save. Survives container restarts and redeploys.

### 10.5 Configure the domain

Application → **Domains** tab → **Add Domain**:

| Field | Value |
|---|---|
| Host | `motorola-api.schbanglabs.com` |
| Port (container) | `4000` |
| HTTPS | On |
| Certificate provider | Let's Encrypt (auto via Traefik) |
| Path | `/` |

Save. Don't expect HTTPS to work yet — DNS isn't pointing at the EC2 yet. That comes in Phase 11.

### 10.6 First deploy

Top right of the Application page → **Deploy**.

Watch the live logs. You'll see:
1. Git clone
2. `docker build` running through the multi-stage Dockerfile (~3 min on first build, faster on subsequent due to layer caching)
3. Image push to local registry / load into Docker
4. Container start
5. `prisma migrate deploy` runs against RDS — first time it creates all tables in the new `motorola` database
6. `node dist/server.js` starts, logs say "Server listening on port 4000"

If anything fails, see Troubleshooting → "Backend container won't stay up".

---

## Phase 11 — DNS for motorola-api.schbanglabs.com

Add an **A record** at whatever DNS provider hosts `schbanglabs.com`:

| Name | Type | Value | TTL |
|---|---|---|---|
| `motorola-api` | A | `<MOTOROLA_EC2_IP>` (from Phase 1.4) | 300 |

Wait 2–5 min, then from your laptop:

```powershell
nslookup motorola-api.schbanglabs.com 8.8.8.8
```

The "Address" line should match the EC2's public IP.

Once DNS resolves, Traefik on the EC2 will request a Let's Encrypt certificate the next time it sees a request to `motorola-api.schbanglabs.com`. Hit the URL in a browser or `curl`:

```powershell
curl https://motorola-api.schbanglabs.com/health
# {"ok":true,"env":"production","service":"motorola-backend"}
```

If you get a cert error for ~1 min after first hit, that's Traefik solving the ACME challenge — normal.

---

## Phase 12 — Frontend on Vercel

Unchanged from the original plan:

1. Vercel → **Add New → Project** → import `Schbang-Labs/motorola-sales-training`.
2. **Root directory**: `frontend`.
3. **Framework**: Next.js (auto).
4. **Environment Variables**:
   - `NEXT_PUBLIC_API_BASE_URL` = `https://motorola-api.schbanglabs.com`
   (set for Production, Preview, Development).
5. **Deploy**.
6. **Domains** → add `motorola-app.schbanglabs.com` → follow Vercel's CNAME instructions and add the CNAME at your DNS provider.

---

## Phase 13 — Migrate existing local data

This step takes your local prototype data (modules, users, generated quizzes, Qdrant vectors, uploaded PDFs) and moves it into the production deploy. **Do this AFTER Phase 10's first successful deploy but BEFORE inviting real users.**

### 13.1 Dump local Postgres

On your laptop with Docker running locally:

```bash
docker exec moto-postgres pg_dump -U moto -d moto \
  --no-owner --no-privileges --format=custom > motorola-local.dump
```

### 13.2 Copy the dump into a backend container (so it can reach RDS)

Dokploy → `motorola-backend` → **Files / Shell** tab → **Open Terminal**.

Or via SSH:
```bash
ssh -i $env:USERPROFILE\.ssh\motorola-key.pem ubuntu@<MOTOROLA_EC2_IP>

# Find the backend container id
docker ps | grep motorola-backend
CID=<paste-container-id>

# Copy the dump from your laptop to the EC2 first
# (run this on your laptop)
scp -i $env:USERPROFILE\.ssh\motorola-key.pem motorola-local.dump ubuntu@<MOTOROLA_EC2_IP>:/home/ubuntu/

# Back on the EC2 — copy into the container
docker cp /home/ubuntu/motorola-local.dump $CID:/tmp/motorola-local.dump
```

### 13.3 Restore the dump on top of the freshly-migrated schema

The Dockerfile already ran `prisma migrate deploy` on first boot, so the empty `motorola` database has tables. We restore data-only.

```bash
docker exec $CID sh -c 'apk add --no-cache postgresql-client'   # alpine doesn't have psql by default
docker exec $CID pg_restore --data-only --no-owner --no-privileges --disable-triggers \
   -d "$DATABASE_URL" /tmp/motorola-local.dump
```

You'll see harmless warnings about table-not-found for triggers — ignore. Verify:

```bash
docker exec $CID psql "$DATABASE_URL" -c '
SELECT
  (SELECT COUNT(*) FROM "Admin") AS admins,
  (SELECT COUNT(*) FROM "Module") AS modules,
  (SELECT COUNT(*) FROM "User") AS users,
  (SELECT COUNT(*) FROM "Progress") AS progress;'
```

Numbers should match your local DB.

> ⚠️ If you ran `npm run seed` already (the Dockerfile's CMD doesn't, but if you triggered it manually), there's already an admin row; restore will conflict. To recover: `DELETE FROM "Admin" WHERE email = '<seed-email>';` and re-run `pg_restore`.

### 13.4 Move local Qdrant vectors

Easiest path is the **snapshot upload** flow we used before, but pointing at the in-cluster Qdrant.

On your laptop:

```bash
# 1. Snapshot local Qdrant
curl -X POST "http://localhost:6333/collections/motorola_kb/snapshots"
# response gives a name like motorola_kb-xxxxx.snapshot

curl -o motorola_kb.snapshot \
  "http://localhost:6333/collections/motorola_kb/snapshots/motorola_kb-xxxxx.snapshot"
```

Copy to EC2:
```powershell
scp -i $env:USERPROFILE\.ssh\motorola-key.pem motorola_kb.snapshot ubuntu@<MOTOROLA_EC2_IP>:/home/ubuntu/
```

On EC2, find the Qdrant container and copy the snapshot in, then trigger a restore:

```bash
QDRANT_CID=$(docker ps -qf name=motorola-qdrant)
docker cp /home/ubuntu/motorola_kb.snapshot $QDRANT_CID:/qdrant/snapshots/

# Tell Qdrant to recover from the snapshot
docker exec $QDRANT_CID curl -X PUT \
  "http://localhost:6333/collections/motorola_kb/snapshots/recover" \
  -H 'Content-Type: application/json' \
  -d '{"location":"file:///qdrant/snapshots/motorola_kb.snapshot"}'
```

Verify:
```bash
docker exec $QDRANT_CID curl http://localhost:6333/collections/motorola_kb
# should show "points_count": <a number > 0>
```

### 13.5 Move local uploaded PDFs

```bash
# From your laptop
scp -i $env:USERPROFILE\.ssh\motorola-key.pem -r backend/uploads/* ubuntu@<MOTOROLA_EC2_IP>:/home/ubuntu/uploads-local/

# On EC2
BACKEND_CID=$(docker ps -qf name=motorola-backend)
docker cp /home/ubuntu/uploads-local/. $BACKEND_CID:/app/uploads/
```

The files are now in the Dokploy volume — they'll persist through restarts.

If your DB rows reference filesystem paths like `./uploads/abc.pdf`, they'll still work since the backend writes to `/app/uploads` and you've placed files there with matching names.

### 13.6 Redeploy to ensure clean state

Dokploy → `motorola-backend` → **Redeploy**. Wait for green status.

---

## Phase 14 — Full-stack verification

1. Open `https://motorola-app.schbanglabs.com` → landing page loads.
2. Sign in with the migrated admin credentials (`ADMIN_SEED_EMAIL` from `deploy-notes.txt`).
3. **Admin → Modules** → confirm your existing modules are listed.
4. Open a module → sections + quizzes are intact.
5. **Admin → Bot tester** → ask a product question → answer cites the right PDF chunk (proves Qdrant has the migrated vectors).
6. **Admin → Users** → see existing users with their progress.

Each "✓" means a service is working:

| Behaviour | Validates |
|---|---|
| Landing page renders | Vercel + DNS |
| Login succeeds | Backend + JWT + cookies + CORS + Postgres |
| Modules list loads | RDS connectivity + data migration |
| Module sections render | Backend, schema, data migration |
| Bot answers cite chunks | Qdrant + OpenRouter + Redis (rate limit) |
| PDF preview opens | Uploads volume + backend file serve |

---

## Phase 15 — Day-2 operations

### Push a code change

```powershell
cd D:\schbang\motorola
git push origin main
```

Frontend redeploys automatically on Vercel. Backend redeploys when Dokploy is configured to auto-build on `main` push (toggle this in the Application → Build settings, called *Auto Deploy*).

If auto-deploy is off, click **Deploy** on the Application page.

### Tail logs

Dokploy → `motorola-backend` → **Logs**. Or from the EC2:
```bash
docker logs -f $(docker ps -qf name=motorola-backend)
```

### Take a Postgres backup

```bash
docker exec $(docker ps -qf name=motorola-backend) \
  pg_dump "$DATABASE_URL" --format=custom > motorola-backup-$(date +%F).dump
```

Run weekly via cron on the EC2:
```bash
crontab -e
```
Add:
```
0 2 * * 0  /usr/bin/docker exec $(/usr/bin/docker ps -qf name=motorola-backend) pg_dump "$DATABASE_URL" --format=custom > /home/ubuntu/backups/motorola-$(date +\%F).dump 2>>/home/ubuntu/backups/cron.log
```

### Rotate `JWT_SECRET`

Change the env var in Dokploy → Redeploy. All sessions are invalidated (everyone has to log in again).

### Scale up the EC2

EC2 → Stop instance → Modify instance type to `t3.medium` → Start. ~3 min downtime.

### Monthly cost

| Component | Monthly |
|---|---|
| EC2 t3.small 24/7 | ~₹1,400 |
| EC2 EBS 30 GiB gp3 | ~₹250 |
| RDS second-brain (already paid) | ₹0 (incremental) |
| Existing Dokploy server (already paid) | ₹0 (incremental) |
| OpenRouter (LLM calls) | usage-based, ~₹500 for 10-user load |
| Vercel (within free tier likely) | ₹0 |
| **Total incremental for Motorola** | **~₹2,150/mo** |

---

## 19. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| **Dokploy "Test Connection" fails** | Public key wasn't appended cleanly to `~/.ssh/authorized_keys` | SSH in manually, `cat ~/.ssh/authorized_keys`, confirm the Dokploy key is on its own line, no extra whitespace |
| **Dokploy SSH but commands time out** | New EC2's SG doesn't allow inbound 22 from Dokploy's IP | Add `13.200.137.130/32` to `motorola-app-sg` for port 22 |
| **`docker compose version` says command not found** | Old standalone docker-compose v1 instead of the v2 plugin | Re-run the Phase 2 install block |
| **`docker ps` says "permission denied"** | The `usermod -aG docker ubuntu` change needs a fresh SSH session | `exit` and SSH in again |
| **Backend container exits with `Can't reach database`** | Either SG missing self-rule on `default`, or `DATABASE_URL` is wrong, or `sslmode=require` missing | Check Dokploy logs; from EC2 try `psql "$DATABASE_URL"` |
| **Backend container exits with `JWT_SECRET must be at least 16 characters`** | env var not set or too short | Re-check Application → Environment in Dokploy |
| **Backend container restarts in a loop right after `prisma migrate deploy`** | Migration succeeded but `node dist/server.js` is crashing — usually a typo in `OPENROUTER_API_KEY` or `REDIS_URL` | `docker logs` reveals the exact error |
| **HTTPS cert fails to provision** | DNS A record not propagated yet, or port 80 isn't reachable from Let's Encrypt's verifiers | Confirm `nslookup` resolves to EC2 IP; confirm port 80 in `motorola-app-sg` is `0.0.0.0/0` |
| **Login works but reloading the page logs you out** | Cookie not shared across `motorola-app` and `motorola-api` subdomains | `COOKIE_DOMAIN=.schbanglabs.com` (with leading dot) — restart container |
| **CORS error in browser console** | `FRONTEND_ORIGIN` doesn't match the Vercel URL exactly | Match protocol, host, no trailing slash; redeploy |
| **Ingestion uploads time out** | Default Traefik proxy timeout too short for large PDFs + OCR | Add `traefik.http.middlewares.timeout.headers.customrequestheaders.X-Forwarded-Timeout=120` middleware via Dokploy → Application → Advanced → Middlewares, or move to `t3.medium` |
| **"Out of memory" during Tesseract OCR** | t3.small at limit | Resize EC2 to t3.medium |
| **Qdrant snapshot recover fails with `path not found`** | The file is in `/qdrant/snapshots/` inside the container but you typed a different path | Confirm with `docker exec ... ls /qdrant/snapshots/` |

---

## Appendix A — Full environment variable reference

| Variable | Required? | Example | Notes |
|---|---|---|---|
| `NODE_ENV` | yes | `production` | |
| `PORT` | yes | `4000` | Match Dokploy "container port" in domain config |
| `FRONTEND_ORIGIN` | yes | `https://motorola-app.schbanglabs.com` | CORS allow-list |
| `COOKIE_DOMAIN` | yes | `.schbanglabs.com` | Leading dot for cross-subdomain |
| `DATABASE_URL` | yes | `postgresql://motorola:...@.../motorola?sslmode=require` | Must include `sslmode=require` for RDS |
| `JWT_SECRET` | yes | 64-char random | Don't reuse across environments |
| `JWT_EXPIRES_IN` | no | `24h` | Default 24h |
| `OPENROUTER_API_KEY` | yes | `sk-or-v1-...` | Without this, /api/chat returns 503 |
| `QDRANT_URL` | yes | `http://motorola-qdrant:6333` | Container-internal hostname |
| `QDRANT_API_KEY` | no | empty | Only needed if Qdrant is exposed publicly |
| `QDRANT_COLLECTION` | no | `motorola_kb` | Default `motorola_kb` |
| `REDIS_URL` | yes | `redis://motorola-redis:6379` | Container-internal hostname |
| `RETRIEVAL_MIN_TOP_SCORE` | no | `0.40` | Tuned default. Don't change without testing. |
| `RETRIEVAL_MIN_CHUNKS` | no | `2` | |
| `RETRIEVAL_CHUNK_THRESHOLD` | no | `0.30` | |
| `RATE_LIMIT_PER_MINUTE` | no | `20` | Per-user requests/min |
| `UPLOAD_DIR` | no | `/app/uploads` | Falls back here when `S3_BUCKET` is unset |
| `S3_BUCKET` | no | (empty) | Set only if you want to switch to S3 later |
| `S3_REGION` | no | (empty) | |
| `AWS_ACCESS_KEY_ID` | no | (empty) | |
| `AWS_SECRET_ACCESS_KEY` | no | (empty) | |
| `ADMIN_SEED_EMAIL` | yes | `admin@schbanglabs.com` | Created on first migration if no admin exists |
| `ADMIN_SEED_PASSWORD` | yes | strong password | |
| `WHATSAPP_PHONE_ID` | no | (empty until you wire WhatsApp) | |
| `WHATSAPP_TOKEN` | no | (empty until you wire WhatsApp) | |
| `WHATSAPP_VERIFY_TOKEN` | no | random hex | Must match Meta dashboard config |

---

## Appendix B — Why each component exists

| Component | Replaces in dev | Why this in prod |
|---|---|---|
| New EC2 (`motorola-app`) | docker-compose backend service | Real Linux host, real IP, real Docker daemon |
| `motorola-app-sg` | (n/a) | Lets only 80/443/SSH in from the right sources |
| `default` SG attached too | (n/a) | Reaches `second-brain` RDS over the private VPC network |
| Dokploy Remote Server | (n/a) | Lets one Dokploy control plane manage many independent host servers |
| Project-specific Traefik (optional) | (n/a) | Per-project ingress isolation if you don't want to share the system Traefik |
| Dokploy Redis service | `moto-redis` in compose | Persistent volume, restart-on-failure, Dokploy-managed |
| Dokploy Qdrant service | `moto-qdrant` in compose | Same |
| Dokploy Application (backend) | `moto-backend` in compose | Git-pull, multi-stage build, env mgmt, log streaming, all from the UI |
| Dokploy volume `motorola-uploads` | `backend-uploads` named volume | Survives container restarts / redeploys |
| AWS RDS `second-brain` (motorola DB) | `moto-postgres` container | Managed backups, version upgrades, monitoring |
| Vercel | `moto-frontend` container | CDN edge, instant rollbacks, preview deploys |
| OpenRouter | (same) | Single API key for chat + embeddings |
| Production Dockerfile | dev Dockerfile (`npm run dev`) | Compiled output, no devDeps, migrations on boot |

---

**End of plan.** Once Phase 14 is green, you're live.

For changes to this document, edit `docs/DEPLOY-DOKPLOY.md` and regenerate the PDF.
