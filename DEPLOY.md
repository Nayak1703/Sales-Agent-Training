# Deploy Guide

How to host this project for real users. Frontend → **Vercel**. Backend → **AWS** (EC2 + RDS + ElastiCache, plus a managed Qdrant). Read top-to-bottom once before doing anything.

---

## What you're deploying

```
┌──────────────────────┐         ┌────────────────────────────┐
│   Vercel             │         │   AWS                      │
│   ─────────          │  HTTPS  │   ───                      │
│   Next.js frontend   │ ──────► │   EC2 (Node API + worker)  │
│   (admin + agent UI) │         │     ├─► RDS Postgres       │
└──────────────────────┘         │     ├─► ElastiCache Redis  │
                                 │     └─► Qdrant Cloud       │
                                 │   S3 (uploaded PDFs)       │
                                 └────────────────────────────┘
```

You will need:
- a domain (e.g. `motorola-sales.example.com`) — optional but recommended
- AWS account
- Vercel account (free tier is fine)
- Qdrant Cloud account (free tier: 1GB cluster)
- OpenRouter API key
- WhatsApp Cloud API credentials (only if you want WhatsApp; the chat playground works without)

---

# Part A — Backend on AWS

We'll use **5 AWS services**: EC2 (server), RDS (Postgres), ElastiCache (Redis), S3 (uploaded PDFs), and a security group glue. Qdrant runs on Qdrant Cloud (separate provider, easier than self-hosting).

### A1. Create the VPC + security group

You can use the default VPC. Create **one new security group**, call it `motorola-backend-sg`:

| Inbound rule | Port | Source |
|---|---|---|
| HTTP  | 80   | 0.0.0.0/0 |
| HTTPS | 443  | 0.0.0.0/0 |
| SSH   | 22   | Your office IP only |

Postgres / Redis are reached **only from inside the VPC**, so they don't need public inbound rules.

### A2. RDS Postgres

1. AWS Console → RDS → **Create database**
2. Engine: **PostgreSQL 16**
3. Template: **Production** (or Dev/Test if you want it cheap)
4. Settings:
   - DB instance identifier: `motorola-db`
   - Master username: `motoadmin`
   - Master password: *(save it somewhere safe — you'll need it)*
5. Instance: `db.t4g.micro` (~ ₹1,200/month) is plenty for the demo
6. Storage: 20 GB gp3
7. Connectivity:
   - VPC: default
   - **Public access: No**
   - VPC security group: `motorola-backend-sg`
8. Additional config: initial DB name `motorola`
9. Create — wait ~5 min.

When it's ready, copy the **endpoint** (looks like `motorola-db.xxxxx.ap-south-1.rds.amazonaws.com`). Your connection string:

```
postgresql://motoadmin:YOUR_PASSWORD@motorola-db.xxxxx.ap-south-1.rds.amazonaws.com:5432/motorola
```

### A3. ElastiCache Redis

1. AWS Console → ElastiCache → **Create Redis OSS cluster**
2. Cluster mode: **disabled**
3. Name: `motorola-redis`
4. Node type: `cache.t4g.micro`
5. Replicas: 0 (single node is fine for the demo)
6. Subnet group: default
7. Security group: `motorola-backend-sg`
8. Encryption in transit: off (simplifies the connection string)
9. Create — wait ~5 min.

Copy the **Primary endpoint**:

```
redis://motorola-redis.xxxxx.cache.amazonaws.com:6379
```

### A4. S3 for uploaded PDFs

1. S3 → **Create bucket**: `motorola-uploads-prod` (must be globally unique — adjust if taken)
2. Region: same as everything else (e.g. `ap-south-1`)
3. Block all public access: **yes** (PDFs are private)
4. Create.
5. IAM → **Users** → Create user `motorola-app`:
   - Attach inline policy (replace bucket name):
     ```json
     {
       "Version": "2012-10-17",
       "Statement": [{
         "Effect": "Allow",
         "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::motorola-uploads-prod/*"
       }]
     }
     ```
   - Generate an **access key** → save `Access key ID` + `Secret access key`.

### A5. Qdrant Cloud

1. Sign up at https://cloud.qdrant.io
2. Create a free cluster (1 GB, ap-south-1 or nearest region)
3. From the cluster page, copy:
   - **Cluster URL**: `https://xxxxx.qdrant.io`
   - **API key** (generate one under "Access management")

### A6. EC2 instance (the API server)

1. EC2 → **Launch instance**
2. Name: `motorola-api`
3. AMI: **Ubuntu Server 22.04 LTS**
4. Instance type: `t3.small` (2 vCPU, 2 GB RAM — minimum for OCR/Tesseract during ingestion). Upgrade to `t3.medium` if you'll ingest many large PDFs.
5. Key pair: create new (e.g. `motorola-key.pem`) — download and `chmod 400` it
6. Network:
   - VPC: default
   - Security group: `motorola-backend-sg`
   - Auto-assign public IP: **yes**
7. Storage: 20 GB gp3
8. Launch.

Wait ~2 min, then SSH in:

```bash
chmod 400 motorola-key.pem
ssh -i motorola-key.pem ubuntu@<EC2_PUBLIC_IP>
```

### A7. Install runtime on EC2

```bash
# Node 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs build-essential git nginx

# pm2 (keeps the API running and restarts on crash)
sudo npm install -g pm2

# Postgres client (for prisma migrate)
sudo apt-get install -y postgresql-client
```

### A8. Clone and configure the app

```bash
cd /home/ubuntu
git clone https://github.com/Schbang-Labs/motorola-sales-training.git
cd motorola-sales-training/backend
npm ci
```

Create `.env`:

```bash
nano .env
```

Paste (fill in your actual values):

```env
NODE_ENV=production
PORT=4000

# CORS — your Vercel domain. We'll fill the real one in after Part B.
FRONTEND_ORIGIN=https://motorola-sales.vercel.app
COOKIE_DOMAIN=.motorola-sales.example.com   # leave blank for the .vercel.app default

# Postgres (from A2)
DATABASE_URL=postgresql://motoadmin:PASSWORD@motorola-db.xxxxx.ap-south-1.rds.amazonaws.com:5432/motorola

# Auth — generate a 32+ char random string
JWT_SECRET=replace-me-with-a-long-random-string-min-32-chars
JWT_EXPIRES_IN=24h

# LLM
OPENROUTER_API_KEY=sk-or-v1-...

# Qdrant (from A5)
QDRANT_URL=https://xxxxx.qdrant.io
QDRANT_API_KEY=...
QDRANT_COLLECTION=motorola_kb

# Redis (from A3)
REDIS_URL=redis://motorola-redis.xxxxx.cache.amazonaws.com:6379

# RAG tuning (these defaults work)
RETRIEVAL_MIN_TOP_SCORE=0.40
RETRIEVAL_MIN_CHUNKS=2
RETRIEVAL_CHUNK_THRESHOLD=0.30
RATE_LIMIT_PER_MINUTE=20

# S3 (from A4)
S3_BUCKET=motorola-uploads-prod
S3_REGION=ap-south-1
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=...

# Admin seed
ADMIN_SEED_EMAIL=admin@motorola.example.com
ADMIN_SEED_PASSWORD=ChangeMe!StrongPasswordHere

# WhatsApp (optional — leave empty if not using)
WHATSAPP_PHONE_ID=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=change-me-to-a-random-string
```

Save (`Ctrl+O`, `Enter`, `Ctrl+X`).

### A9. Run migrations + seed + build

```bash
npx prisma generate
npx prisma migrate deploy
npm run seed
npm run build
```

### A10. Start the API with pm2

```bash
pm2 start dist/server.js --name motorola-api
pm2 save
pm2 startup    # follow the printed command to auto-start on reboot
```

Verify it's running:

```bash
curl http://localhost:4000/health
# → {"ok":true,"env":"production","service":"motorola-backend"}
```

### A11. Nginx reverse proxy + HTTPS

We'll put nginx in front of the Node API so we get HTTPS via Let's Encrypt.

Point your domain (e.g. `api.motorola-sales.example.com`) at the EC2 public IP via your DNS provider (A record).

Then on the EC2 box:

```bash
sudo nano /etc/nginx/sites-available/motorola-api
```

```nginx
server {
    listen 80;
    server_name api.motorola-sales.example.com;

    client_max_body_size 50M;   # ingestion uploads can be large

    location / {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/motorola-api /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# Add HTTPS
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.motorola-sales.example.com
# Choose option 2 (redirect HTTP → HTTPS)
```

Test:

```bash
curl https://api.motorola-sales.example.com/health
```

Backend is live.

---

# Part B — Frontend on Vercel

### B1. Push the repo (already on GitHub: `Schbang-Labs/motorola-sales-training`)

### B2. Import to Vercel

1. Go to https://vercel.com → **Add New → Project**
2. Import `Schbang-Labs/motorola-sales-training`
3. **Root directory**: `frontend` (important — repo is a monorepo)
4. Framework preset: Next.js (auto-detected)
5. Build command: leave default (`next build`)
6. Output directory: leave default

### B3. Environment variables

In the import screen → **Environment Variables**:

| Key | Value |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `https://api.motorola-sales.example.com` |

Click **Deploy**. Wait ~2 min.

Vercel will give you a URL like `motorola-sales.vercel.app`. Open it — you should see the landing page.

### B4. Wire the domain (optional)

In Vercel project → **Settings → Domains** → add `motorola-sales.example.com`. Follow Vercel's DNS instructions (add a CNAME at your registrar).

### B5. Update backend `FRONTEND_ORIGIN`

Back on the EC2 box, edit `.env` and replace the placeholder with the real Vercel URL (or your custom domain). Then restart:

```bash
nano /home/ubuntu/motorola-sales-training/backend/.env
# update FRONTEND_ORIGIN=https://motorola-sales.example.com
pm2 restart motorola-api
```

Cookies won't work cross-origin without this. If you're using Vercel's default `.vercel.app` domain, leave `COOKIE_DOMAIN` empty in `.env`. If you have a custom domain, set `COOKIE_DOMAIN=.motorola-sales.example.com` so the cookie is valid for both `motorola-sales.example.com` (frontend) and `api.motorola-sales.example.com` (backend).

---

# Part C — Verify the deploy

1. Open `https://motorola-sales.example.com` (or the Vercel URL)
2. Login as admin with `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` from your `.env`
3. Upload a PDF, generate a module, check it lands in Qdrant (Qdrant Cloud dashboard → Collections → `motorola_kb` → points count goes up)
4. Open the Bot playground (`/admin/chat-test`) — ask a product question
5. If WhatsApp is configured: agent users get pinged on their registered number

---

# Part E — Migrating your current local data

You have data locally that you want in production: Postgres records (admin, modules, sections, quizzes, progress), Qdrant vectors (embedded chunks for RAG), and uploaded PDFs (in `./backend/uploads`). Move all three before going live, **otherwise the new deploy starts empty**.

**Do this AFTER Part A finishes (RDS + Qdrant Cloud + S3 are created) but BEFORE Part B (don't let users hit the empty system).**

### E1. Dump local Postgres → restore to RDS

On your **local machine** (Windows, where the docker DB lives on port 55432):

```bash
# Dump (run from anywhere; uses Postgres in your Docker)
pg_dump "postgresql://motorola:motorola@localhost:55432/motorola" \
  --no-owner --no-privileges --format=custom \
  -f motorola-local.dump
```

If you don't have `pg_dump` on the host, run it inside the docker container:

```bash
docker exec motorola-postgres pg_dump -U motorola -d motorola \
  --no-owner --no-privileges --format=custom > motorola-local.dump
```

Now restore to RDS. Easiest path: copy the dump to the EC2 box (it's already in the VPC and can reach RDS):

```bash
scp -i motorola-key.pem motorola-local.dump ubuntu@<EC2_IP>:/home/ubuntu/
ssh -i motorola-key.pem ubuntu@<EC2_IP>
```

On EC2:

```bash
# Run the Prisma migrations FIRST so the schema exists, then restore data
cd /home/ubuntu/motorola-sales-training/backend
npx prisma migrate deploy

# Restore (use --data-only because schema came from prisma)
pg_restore --data-only --no-owner --no-privileges \
  -d "postgresql://motoadmin:PASSWORD@motorola-db.xxxxx.ap-south-1.rds.amazonaws.com:5432/motorola" \
  /home/ubuntu/motorola-local.dump
```

You'll see harmless warnings about "table already exists" — that's fine, we only wanted the rows. Verify:

```bash
psql "postgresql://motoadmin:PASSWORD@motorola-db.xxxxx.ap-south-1.rds.amazonaws.com:5432/motorola" \
  -c 'SELECT COUNT(*) FROM "Admin"; SELECT COUNT(*) FROM "Module"; SELECT COUNT(*) FROM "User";'
```

The counts should match your local DB. **Skip running `npm run seed` in step A9** — the dump already has the admin row, re-seeding will conflict.

### E2. Move uploaded PDFs to S3

Local PDFs are at `backend/uploads/`. They're referenced by `Module.sourceUrl` in the DB, so the easiest thing is to upload them to S3 keeping the same filenames.

On your **local machine**, install AWS CLI if you don't have it, then:

```bash
aws configure
# paste the AKIA... access key + secret from step A4
# region: ap-south-1 (or whatever you used)

aws s3 sync ./backend/uploads s3://motorola-uploads-prod/uploads/
```

If your local `Module.sourceUrl` values look like `./uploads/abc.pdf`, you'll need to rewrite them to point at S3. Run this once against RDS:

```sql
UPDATE "Module"
SET "sourceUrl" = REPLACE("sourceUrl", './uploads/', 's3://motorola-uploads-prod/uploads/');
```

(Adjust the LIKE/REPLACE patterns to match what's actually in your column — `psql ... -c 'SELECT "sourceUrl" FROM "Module" LIMIT 5;'` will show you.)

### E3. Copy Qdrant vectors to Qdrant Cloud

The vectors are the most expensive thing to lose (they cost LLM-embedding API credits to regenerate). Two options:

**Option A — Snapshot + restore (recommended, no re-embedding cost):**

```bash
# On your local machine, with Qdrant running in docker:
curl -X POST "http://localhost:6333/collections/motorola_kb/snapshots"
# Response: { "result": { "name": "motorola_kb-xxxx.snapshot", ... } }

# Download the snapshot file:
curl -o motorola_kb.snapshot \
  "http://localhost:6333/collections/motorola_kb/snapshots/motorola_kb-xxxx.snapshot"

# Upload to Qdrant Cloud (replace URL + API key):
curl -X POST \
  "https://xxxxx.qdrant.io/collections/motorola_kb/snapshots/upload" \
  -H "api-key: YOUR_QDRANT_API_KEY" \
  -F "snapshot=@motorola_kb.snapshot"
```

**Option B — Re-ingest from scratch (simpler, costs a few cents in embedding fees):**

Skip the snapshot. Once the new deploy is live, log in as admin and re-upload each PDF through the UI. The ingestion pipeline will re-chunk, re-embed, and push fresh vectors to Qdrant Cloud. The downside is you'll regenerate the auto-generated sections/quizzes — so if you've manually edited any module content in the DB, **use Option A**.

### E4. Verify the migration

After Part B is done and Vercel is live:

1. Log in with your **existing admin password** (not the seed default — the dump preserved your real password hash)
2. Modules list shows everything you had locally
3. Open a module → sections + quizzes are present
4. Bot playground → ask a product question → retrieval returns chunks (means Qdrant has data)
5. Admin → Users → existing users are listed with their progress intact

If any of those fail, check the troubleshooting at the bottom, or re-run E1/E2/E3 carefully.

---

# Part D — Day-2 things

### Deploys
```bash
ssh -i motorola-key.pem ubuntu@<EC2_IP>
cd /home/ubuntu/motorola-sales-training
git pull
cd backend
npm ci
npx prisma migrate deploy
npm run build
pm2 restart motorola-api
```
Frontend redeploys automatically on every push to `main` (Vercel watches the repo).

### Logs
```bash
pm2 logs motorola-api          # tail
pm2 logs motorola-api --lines 200
```

### DB backup
RDS does automated daily snapshots by default (7-day retention). Verify in RDS → your instance → Maintenance & backups.

### Costs (rough, ap-south-1)
- EC2 t3.small:          ~ ₹1,400/mo
- RDS db.t4g.micro:      ~ ₹1,200/mo
- ElastiCache t4g.micro: ~ ₹1,100/mo
- S3 (low traffic):      ~ ₹100/mo
- Qdrant Cloud free:     ₹0
- **Total:** ~ ₹3,800/mo

---

# Troubleshooting

**Frontend can't reach backend (CORS error)**
→ `FRONTEND_ORIGIN` in backend `.env` doesn't match the Vercel URL exactly (https vs http, trailing slash, etc.). Fix it, `pm2 restart motorola-api`.

**Login works but immediately logs out**
→ Cross-origin cookie issue. Make sure both frontend and backend are on HTTPS, and `COOKIE_DOMAIN` is set correctly (or blank for `.vercel.app`).

**Ingestion uploads time out**
→ Nginx `client_max_body_size` too small (set to 50M above), or EC2 too small for OCR. Bump to `t3.medium`.

**Prisma migrate fails: "can't reach database"**
→ Security group on RDS doesn't allow EC2. Both should be in `motorola-backend-sg`, and that SG must have a self-referencing rule (allow inbound Postgres 5432 from the same SG). Add it: RDS SG → Inbound rules → Add rule → Postgres → Source: `motorola-backend-sg`.

**Qdrant: "collection not found"**
→ First-time ingestion auto-creates the collection. If it's failing, the API key is wrong or the URL is missing `https://`.

**WhatsApp webhook isn't firing**
→ Meta dashboard → WhatsApp → Configuration → Webhook URL must be `https://api.motorola-sales.example.com/api/whatsapp/webhook` and the verify token must match `WHATSAPP_VERIFY_TOKEN`.
