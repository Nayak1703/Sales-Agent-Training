# Deploy Guide — Paid AWS + Vercel

You already have paid AWS and Vercel accounts. This guide skips signups and free-tier caveats and goes straight to the steps. Frontend → **Vercel**. Backend → **AWS** (EC2 + RDS + ElastiCache + S3). Vector DB → **Qdrant Cloud** (separate provider — easier than self-hosting on EC2).

Read top-to-bottom once before doing anything. Pick a region and stick to it (this guide assumes `ap-south-1`, swap as needed).

---

## What you're deploying

```
┌──────────────────────┐         ┌────────────────────────────────┐
│   Vercel             │         │   AWS (ap-south-1, one VPC)    │
│   Next.js frontend   │  HTTPS  │   EC2  (Node API + worker)     │
│   custom domain      │ ──────► │     ├─► RDS Postgres 16        │
│   auto deploys       │         │     ├─► ElastiCache Redis      │
└──────────────────────┘         │     ├─► S3 (private uploads)   │
                                 │     └─► Qdrant Cloud (HTTPS)   │
                                 │   ACM cert + ALB (optional)    │
                                 └────────────────────────────────┘
```

You will need:
- two subdomains: `app.motorola-sales.example.com` (frontend) and `api.motorola-sales.example.com` (backend)
- OpenRouter API key
- Qdrant Cloud account + cluster (free tier is fine; upgrade if collection grows past 1 GB)
- WhatsApp Cloud API credentials (optional — chat playground works without)

---

# Part A — Backend on AWS

### A1. Security group

Console → VPC → Security groups → **Create** `motorola-backend-sg` in your VPC:

| Inbound | Port  | Source            | Purpose |
|--------|-------|-------------------|---------|
| HTTP   | 80    | 0.0.0.0/0         | nginx redirect to HTTPS |
| HTTPS  | 443   | 0.0.0.0/0         | API traffic |
| SSH    | 22    | your office IP /32 | ops only |
| Custom | 5432  | sg-self           | EC2 → RDS |
| Custom | 6379  | sg-self           | EC2 → Redis |

The "sg-self" rules let resources in the same SG talk to each other on those ports without going through the public internet.

### A2. RDS Postgres

RDS → **Create database**
- Engine: **PostgreSQL 16**
- Template: **Production** (enables Multi-AZ + 7-day backups by default — keep both)
- DB identifier: `motorola-db`
- Master username: `motoadmin`, password: *(save in your secret manager)*
- Instance: **db.t4g.medium** (2 vCPU / 4 GB) — comfortable for the workload
- Storage: 50 GB gp3, **enable autoscaling** to 200 GB
- Connectivity: your VPC, **Public access: No**, SG: `motorola-backend-sg`
- Initial DB name: `motorola`
- Performance Insights: on
- Deletion protection: on

Wait ~10 min. Save the endpoint:
```
postgresql://motoadmin:PASSWORD@motorola-db.xxxxx.ap-south-1.rds.amazonaws.com:5432/motorola
```

### A3. ElastiCache Redis

ElastiCache → **Redis OSS clusters** → Create
- Mode: **disabled** (single-shard is plenty)
- Name: `motorola-redis`
- Node: **cache.t4g.small** (1.5 GB) — handles BullMQ + OTP + idempotency easily
- Replicas: 1 (auto-failover)
- Subnet group: your private subnets
- SG: `motorola-backend-sg`
- Encryption in transit: **off** (simpler `redis://` URL — fine since traffic never leaves your VPC)
- Backup: daily, 5-day retention

Endpoint:
```
redis://motorola-redis.xxxxx.cache.amazonaws.com:6379
```

### A4. S3 + IAM for uploads

S3 → **Create bucket** `motorola-uploads-prod`
- Region: same as everything else
- Block all public access: **on**
- Versioning: **on** (catches accidental deletes)
- Default encryption: **SSE-S3** (or KMS if your org requires it)

Use an **IAM role attached to the EC2 instance** instead of long-lived access keys.

IAM → Roles → **Create role**
- Trusted entity: **AWS service → EC2**
- Name: `motorola-ec2-role`
- Inline policy:
```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject", "s3:ListBucket"],
    "Resource": [
      "arn:aws:s3:::motorola-uploads-prod",
      "arn:aws:s3:::motorola-uploads-prod/*"
    ]
  }]
}
```

The AWS SDK will pick up credentials automatically from the instance role — leave `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` **unset** in `.env`.

### A5. Qdrant Cloud

https://cloud.qdrant.io → create a paid cluster in `ap-south-1` (or nearest to your EC2). Copy:
- Cluster URL: `https://xxxxx.qdrant.io`
- API key (Access management → create)

### A6. EC2 instance

EC2 → **Launch instance**
- Name: `motorola-api`
- AMI: **Ubuntu Server 22.04 LTS**
- Instance type: **t3.medium** (2 vCPU / 4 GB) — enough headroom for Tesseract OCR during ingestion. Use `t3.large` if you'll ingest many large PDFs in parallel.
- Key pair: `motorola-key.pem` (`chmod 400` after download)
- VPC: same, **public subnet** with auto-assign public IP **on**
- SG: `motorola-backend-sg`
- **Advanced → IAM instance profile**: `motorola-ec2-role` (from A4)
- Storage: 30 GB gp3
- Enable detailed CloudWatch monitoring

SSH in:
```bash
chmod 400 motorola-key.pem
ssh -i motorola-key.pem ubuntu@<EC2_PUBLIC_IP>
```

### A7. Install runtime

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs build-essential git nginx postgresql-client unzip
sudo npm install -g pm2

# AWS CLI v2 (used for S3 sync during data migration)
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install
```

### A8. Clone and configure

```bash
cd /home/ubuntu
git clone https://github.com/Schbang-Labs/motorola-sales-training.git
cd motorola-sales-training/backend
npm ci
```

Create `.env`:
```env
NODE_ENV=production
PORT=4000

FRONTEND_ORIGIN=https://app.motorola-sales.example.com
COOKIE_DOMAIN=.motorola-sales.example.com

DATABASE_URL=postgresql://motoadmin:PASSWORD@motorola-db.xxxxx.ap-south-1.rds.amazonaws.com:5432/motorola

JWT_SECRET=<openssl rand -hex 32>
JWT_EXPIRES_IN=24h

OPENROUTER_API_KEY=sk-or-v1-...

QDRANT_URL=https://xxxxx.qdrant.io
QDRANT_API_KEY=...
QDRANT_COLLECTION=motorola_kb

REDIS_URL=redis://motorola-redis.xxxxx.cache.amazonaws.com:6379

RETRIEVAL_MIN_TOP_SCORE=0.40
RETRIEVAL_MIN_CHUNKS=2
RETRIEVAL_CHUNK_THRESHOLD=0.30
RATE_LIMIT_PER_MINUTE=20

S3_BUCKET=motorola-uploads-prod
S3_REGION=ap-south-1
# AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY intentionally omitted —
# the EC2 instance role from A4 provides credentials.

ADMIN_SEED_EMAIL=admin@motorola.example.com
ADMIN_SEED_PASSWORD=<strong-password>

WHATSAPP_PHONE_ID=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=<openssl rand -hex 16>
```

### A9. Migrations + build + start

**If you are migrating existing data, do Part E first, then come back here.** Otherwise:

```bash
npx prisma generate
npx prisma migrate deploy
npm run seed         # SKIP if you ran Part E — your dump already has the admin
npm run build
pm2 start dist/server.js --name motorola-api
pm2 save
pm2 startup          # run the command pm2 prints
```

Health check:
```bash
curl http://localhost:4000/health
```

### A10. Nginx + HTTPS (Let's Encrypt)

Point `api.motorola-sales.example.com` at the EC2 public IP (A record at your DNS provider).

```bash
sudo nano /etc/nginx/sites-available/motorola-api
```
```nginx
server {
    listen 80;
    server_name api.motorola-sales.example.com;
    client_max_body_size 50M;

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
sudo nginx -t && sudo systemctl reload nginx
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.motorola-sales.example.com
```
Pick redirect-HTTP-to-HTTPS when prompted. Test:
```bash
curl https://api.motorola-sales.example.com/health
```

> **Alternative for paid setups:** put an **ALB + ACM cert** in front of EC2 instead of nginx+certbot. Same outcome, but cert renewal is handled by AWS and you can later add autoscaling. Skip this for now if you don't already use ALB elsewhere — nginx is one fewer moving part.

---

# Part B — Frontend on Vercel

### B1. Import repo

Vercel → **Add New → Project** → import `Schbang-Labs/motorola-sales-training`.
- **Root Directory: `frontend`** ← critical, repo is a monorepo
- Framework: Next.js (auto-detected)
- Node version: 20 (Project Settings → General)

### B2. Environment variables

Settings → Environment Variables. Add for **all three** targets (Production, Preview, Development):

| Key | Value |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `https://api.motorola-sales.example.com` |

Since you're on Vercel Pro, you can also set a **Preview** override pointing at a staging backend later if you spin one up.

### B3. Custom domain

Settings → Domains → add `app.motorola-sales.example.com`. Vercel will give you a CNAME — add it at your registrar. SSL auto-provisions in ~1 min.

### B4. Deploy

Trigger first deploy (push to `main` or click Redeploy). Vercel auto-redeploys every push to `main` from now on.

### B5. Backend CORS check

On EC2, confirm `.env` `FRONTEND_ORIGIN=https://app.motorola-sales.example.com` exactly matches the live URL (protocol, no trailing slash). If you changed it:
```bash
pm2 restart motorola-api
```

`COOKIE_DOMAIN=.motorola-sales.example.com` lets the auth cookie span both subdomains — required for login to stick.

### B6. (Optional, Vercel Pro) Password-protect previews

Settings → Deployment Protection → enable **Vercel Authentication** for Preview branches so non-prod URLs aren't crawlable.

---

# Part C — Verify

1. `https://app.motorola-sales.example.com` loads
2. Log in as `ADMIN_SEED_EMAIL` (or your migrated admin) → lands on dashboard
3. Upload a small PDF → ingestion completes → vectors appear in Qdrant Cloud dashboard
4. `/admin/chat-test` → ask a product question → answer cites the PDF
5. (If WhatsApp set up) "Ping me" sends a real WhatsApp message

---

# Part E — Migrating your current local data

You have local data — admin, modules, sections, quizzes, user progress, Qdrant vectors, uploaded PDFs in `./backend/uploads`. **Do this AFTER Part A (RDS/Qdrant Cloud/S3 ready) but BEFORE Part B goes live to real users.**

### E1. Dump local Postgres → restore to RDS

On your **local machine** (the docker DB lives on port 55432):

```bash
docker exec motorola-postgres pg_dump -U motorola -d motorola \
  --no-owner --no-privileges --format=custom > motorola-local.dump
```

Copy to EC2 (EC2 is inside the VPC, so it can reach RDS):
```bash
scp -i motorola-key.pem motorola-local.dump ubuntu@<EC2_IP>:/home/ubuntu/
ssh -i motorola-key.pem ubuntu@<EC2_IP>
```

On EC2 — create schema first via Prisma, then restore rows:
```bash
cd /home/ubuntu/motorola-sales-training/backend
npx prisma migrate deploy

pg_restore --data-only --no-owner --no-privileges \
  --disable-triggers \
  -d "postgresql://motoadmin:PASSWORD@motorola-db.xxxxx.ap-south-1.rds.amazonaws.com:5432/motorola" \
  /home/ubuntu/motorola-local.dump
```

Verify row counts:
```bash
psql "postgresql://motoadmin:PASSWORD@motorola-db.xxxxx.ap-south-1.rds.amazonaws.com:5432/motorola" \
  -c 'SELECT
    (SELECT COUNT(*) FROM "Admin") admins,
    (SELECT COUNT(*) FROM "Module") modules,
    (SELECT COUNT(*) FROM "User") users,
    (SELECT COUNT(*) FROM "Progress") progress;'
```

Numbers should match your local DB. **Now skip `npm run seed` in A9** — the dump already has the admin row, re-seeding would error on the duplicate.

### E2. Upload PDFs to S3

Local PDFs are in `backend/uploads/`. From your **local machine**:

```bash
aws configure                           # one-time, use any IAM user with s3:PutObject
aws s3 sync ./backend/uploads s3://motorola-uploads-prod/uploads/ --storage-class STANDARD
```

If `Module.sourceUrl` in your local DB points at `./uploads/abc.pdf` (filesystem paths), rewrite them to S3 keys. First check the format:
```sql
SELECT id, "sourceUrl" FROM "Module" LIMIT 5;
```

Then update (adjust pattern to match):
```sql
UPDATE "Module"
SET "sourceUrl" = REPLACE("sourceUrl", './uploads/', 's3://motorola-uploads-prod/uploads/');
```

### E3. Move Qdrant vectors

**Option A — Snapshot (recommended, no re-embedding cost):**

```bash
# Local — create + download snapshot
curl -X POST "http://localhost:6333/collections/motorola_kb/snapshots"
# response gives a name like motorola_kb-2026-05-11-12-00-00.snapshot

curl -o motorola_kb.snapshot \
  "http://localhost:6333/collections/motorola_kb/snapshots/motorola_kb-2026-05-11-12-00-00.snapshot"

# Upload to Qdrant Cloud
curl -X POST \
  "https://xxxxx.qdrant.io/collections/motorola_kb/snapshots/upload?priority=snapshot" \
  -H "api-key: YOUR_QDRANT_API_KEY" \
  -F "snapshot=@motorola_kb.snapshot"
```

**Option B — Re-ingest:** skip the snapshot, log in as admin after the deploy is live, re-upload each PDF through the UI. Costs a few cents in embedding fees. **Don't pick this if you've manually edited any module content in the DB** — re-ingestion regenerates the auto-built sections + quizzes.

### E4. Verify migration

After Part B:
- Log in with your **existing** admin password (dump preserved the hash)
- Modules list matches local
- Open a module → sections + quizzes present
- Bot playground → product question returns cited chunks (proves Qdrant has data)
- Admin → Users → existing users with progress intact

---

# Part D — Day-2 ops

### Backend deploys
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

### Frontend deploys
Push to `main` — Vercel rebuilds automatically. Preview deploys for every PR.

### Logs + monitoring
```bash
pm2 logs motorola-api --lines 200
pm2 monit                      # live dashboard
```

CloudWatch already captures RDS + ElastiCache + EC2 system metrics (you have detailed monitoring on from A6). Set CloudWatch alarms on:
- RDS CPU > 80% for 5 min
- ElastiCache evictions > 0
- EC2 status check failed

### Backups
- RDS: automated snapshots daily, 7-day retention (already on). Take a manual snapshot before risky migrations.
- S3: versioning is on (A4) — recover deleted files via the S3 console.
- Qdrant Cloud: snapshot weekly via cron: `curl -X POST .../snapshots -H "api-key: ..."`.

### Rotating secrets
- `JWT_SECRET`: changing logs everyone out. Coordinate.
- `OPENROUTER_API_KEY`: just swap and `pm2 restart`.
- DB password: RDS → Modify → New password, then update `.env` and restart.

### Indicative monthly cost (paid AWS, ap-south-1)
- EC2 t3.medium 24/7:      ~ ₹2,800
- RDS db.t4g.medium MultiAZ: ~ ₹6,500
- ElastiCache t4g.small:   ~ ₹2,200
- S3 + transfer (light):   ~ ₹200
- Qdrant Cloud (1 GB):     free, or ~ ₹2,000 for the next tier
- Data transfer / NAT:     ~ ₹500
- **Total:** ~ ₹12,200/mo with full Multi-AZ HA. Drop to ~ ₹6k by using single-AZ RDS + single-node ElastiCache if you don't need HA for this demo.

---

# Troubleshooting

**CORS error in browser**
→ `FRONTEND_ORIGIN` doesn't exactly match the Vercel URL. Re-check protocol, subdomain, no trailing slash. `pm2 restart motorola-api` after fixing.

**Login works, then immediately logs out**
→ Cross-origin cookie. Both sides need HTTPS, and `COOKIE_DOMAIN=.motorola-sales.example.com` must match the parent domain of both subdomains.

**Prisma can't reach RDS**
→ SG missing self-referencing Postgres 5432 rule. Add it on `motorola-backend-sg` (A1 table).

**Ingestion times out / 502 from nginx**
→ Increase nginx `proxy_read_timeout 120s;` in the location block, or upgrade EC2 to t3.large (Tesseract is CPU-heavy).

**S3 PutObject "AccessDenied"**
→ EC2 instance profile not attached, or the IAM policy doesn't list both `arn:aws:s3:::bucket` AND `arn:aws:s3:::bucket/*`. Re-check A4.

**Qdrant "collection not found" on first chat**
→ Either Part E3 didn't run, or `QDRANT_COLLECTION` doesn't match. First ingestion in fresh deploys auto-creates the collection — try uploading any PDF.

**WhatsApp webhook 403**
→ Meta dashboard → WhatsApp → Configuration. Callback URL: `https://api.motorola-sales.example.com/api/whatsapp/webhook`. Verify token must match `WHATSAPP_VERIFY_TOKEN` exactly.
