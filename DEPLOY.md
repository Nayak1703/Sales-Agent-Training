# Deploy Guide — Step by Step for First-Timers

This is a click-by-click walkthrough. You only have accounts; this guide tells you which buttons to press and what to type in every field.

Plan: **frontend on Vercel**, **backend on AWS** (EC2 + RDS + ElastiCache + S3), **vector DB on Qdrant Cloud**.

**Time budget:** ~3 hours start to finish. **Region:** use `ap-south-1` (Mumbai) — replace if you prefer.

---

## Things you must have ready before you start

Open a text file on your laptop called `deploy-notes.txt`. You'll paste secrets and URLs into it as you go. **Don't lose this file.**

You need:
1. **A domain name.** This guide uses `schbanglabs.com` (you already own it). Two subdomains will be created: `motorola-app.schbanglabs.com` (frontend) and `motorola-api.schbanglabs.com` (backend). DNS records get added at whatever provider hosts schbanglabs.com — you'll do this when the guide tells you (steps A15 and B3).
2. **OpenRouter API key** — sign up at https://openrouter.ai → Keys → Create. Starts with `sk-or-v1-...`. Paste into `deploy-notes.txt` as `OPENROUTER_API_KEY=...`.
3. **AWS account** with billing enabled (you said yes).
4. **Vercel account** with billing enabled (you said yes).
5. **Qdrant Cloud account** — sign up free at https://cloud.qdrant.io.
6. A laptop with these installed:
   - **Git** (https://git-scm.com)
   - **AWS CLI v2** (https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
   - **PostgreSQL client tools** so `pg_dump` / `pg_restore` work (Windows: install via https://www.postgresql.org/download/windows/, just the "Command Line Tools" component).
   - An SSH client. On Windows, use **Git Bash** (comes with Git) — has `ssh` and `scp` built in.

---

# Big picture

```
┌──────────────────────────┐         ┌────────────────────────────────────┐
│ Vercel                   │         │ AWS — one VPC, all in ap-south-1  │
│                          │         │                                    │
│  app.motorola-sales.com  │  HTTPS  │  EC2 (Ubuntu, runs Node API)       │
│  ──> Next.js frontend    │ ──────► │  api.motorola-sales.com            │
│                          │         │    │                               │
└──────────────────────────┘         │    ├─► RDS Postgres (private)      │
                                     │    ├─► ElastiCache Redis (private) │
                                     │    └─► S3 bucket (private)         │
                                     │    └─► Qdrant Cloud (HTTPS)        │
                                     └────────────────────────────────────┘
```

Public traffic from the browser only ever hits Vercel + EC2. RDS, Redis, S3, Qdrant are reached from EC2.

---

# Part A — AWS backend

### A1. Pick your region

Top-right corner of AWS console → click the region dropdown → choose **Asia Pacific (Mumbai) ap-south-1**. Every screen below assumes this region. **If you switch regions later, all resources disappear from the console — they're not deleted, you just can't see them.**

### A2. Create a security group

A "security group" is AWS's firewall. We'll make one and put everything inside it.

1. Top search bar → type **VPC** → open VPC.
2. Left sidebar → **Security groups** → orange button **Create security group**.
3. Fill in:
   - **Security group name:** `motorola-backend-sg`
   - **Description:** `motorola backend traffic`
   - **VPC:** leave the default one selected
4. **Inbound rules** → click **Add rule** 4 times. Set each row:

| Type | Protocol | Port range | Source type | Source |
|------|----------|------------|-------------|--------|
| HTTP | TCP | 80 | Anywhere-IPv4 | 0.0.0.0/0 |
| HTTPS | TCP | 443 | Anywhere-IPv4 | 0.0.0.0/0 |
| SSH | TCP | 22 | My IP | (it autofills) |
| Custom TCP | TCP | 4000 | Custom | (leave blank for now — we come back) |

5. **Outbound rules:** leave default (allow all).
6. Bottom right → **Create security group**.

Now we need the security group to allow itself to talk to itself (so EC2 can reach RDS + Redis).

7. Click into the SG you just made → **Inbound rules** tab → **Edit inbound rules**.
8. **Add rule:**
   - Type: `PostgreSQL`, Source type: `Custom`, Source: start typing `motorola-backend-sg` and pick it from the dropdown.
9. **Add rule** again:
   - Type: `Custom TCP`, Port: `6379`, Source: same — `motorola-backend-sg`.
10. **Save rules**.

The SSH rule says "only my office can SSH in" — that's correct. If your home IP changes, you'll come back here.

### A3. Create the Postgres database (RDS)

1. Search bar → **RDS** (or "Aurora and RDS") → left sidebar → **Databases** → orange **Create database** dropdown.
2. From the dropdown, choose **Full configuration**. (AWS recently split the button into three options: *Express configuration* is too opinionated and skips fields we need; *Restore from S3* is for migrating an existing DB; **Full configuration** = the old "Standard create".)
3. **Engine options:** PostgreSQL.
4. **Engine version:** PostgreSQL 16 (any 16.x is fine).
5. **Templates:** **Production**.
6. **Availability and durability:** Multi-AZ DB instance (one standby).
7. **Settings:**
   - DB instance identifier: `motorola-db`
   - Master username: `motoadmin`
   - **Self managed** credentials → master password: type a long password. **Paste it into `deploy-notes.txt` as `DB_PASSWORD=...`** right now, before you forget.
8. **Instance configuration:**
   - Standard classes → **db.t4g.medium** (2 vCPU, 4 GB).
9. **Storage:**
   - Type: gp3, Allocated: 50 GiB.
   - **Storage autoscaling: enabled**, max: 200 GiB.
10. **Connectivity:**
    - Compute resource: Don't connect to an EC2 compute resource.
    - VPC: default (same one as the SG).
    - DB subnet group: default.
    - **Public access: No** ← critical, the DB stays private.
    - VPC security group: **Choose existing** → remove `default` → add `motorola-backend-sg`.
    - Availability Zone: No preference.
    - Database port: 5432.
11. **Database authentication:** Password authentication.
12. **Additional configuration (expand it):**
    - Initial database name: `motorola` ← must fill this in, otherwise you get an empty server with no DB.
    - Backup retention: 7 days.
    - Enable deletion protection: ✅ on.
13. Bottom → **Create database**.

Wait ~10 minutes. Status goes from "Creating" → "Backing-up" → "Available".

Once Available:
- Click the DB → **Connectivity & security** tab → copy the **Endpoint** (looks like `motorola-db.xyz123.ap-south-1.rds.amazonaws.com`).
- In `deploy-notes.txt`, write:
  ```
  DATABASE_URL=postgresql://motoadmin:THE_PASSWORD_YOU_PICKED@motorola-db.xyz123.ap-south-1.rds.amazonaws.com:5432/motorola
  ```

### A4. Create the Redis cache (ElastiCache)

1. Search bar → **ElastiCache** → left sidebar → **Redis OSS caches** → orange **Create Redis OSS cache**.
2. **Deployment option:** Design your own cache.
3. **Creation method:** Easy create.
4. **Cluster info:**
   - Name: `motorola-redis`
   - Description: anything.
5. **Engine version:** latest 7.x.
6. **Node type:** `cache.t4g.small` (1.5 GB).
7. **Number of replicas:** 1.
8. **Subnet group:** Create new → name it `motorola-cache-subnets` → leave VPC default → keep all subnets.
9. **Security:**
   - **Encryption in transit: off** ← important, simpler `redis://` URLs.
   - Encryption at rest: on (default).
10. **Selected security groups:** click "Manage" → remove default → add `motorola-backend-sg`.
11. **Backup:** Enable, retention 5 days.
12. Bottom → **Create**.

Wait ~8 minutes. Status: Creating → Available.

Once available:
- Click the cache → copy the **Primary endpoint** (something like `master.motorola-redis.xyz.use1.cache.amazonaws.com:6379` — actually it'll be the cluster endpoint).
- In `deploy-notes.txt`:
  ```
  REDIS_URL=redis://<paste-the-endpoint-here>:6379
  ```
  (Strip any `:6379` already in the pasted endpoint — you only want it once.)

### A5. Create the S3 bucket

1. Search bar → **S3** → **Create bucket**.
2. **Bucket name:** `motorola-uploads-prod` (if taken, try `motorola-uploads-yourcompany`).
3. **Region:** Asia Pacific (Mumbai) ap-south-1.
4. **Object Ownership:** ACLs disabled (the default).
5. **Block Public Access settings:** keep all four blocked. ✅✅✅✅
6. **Bucket Versioning:** Enable.
7. **Default encryption:** SSE-S3 (default), bucket key enabled.
8. **Create bucket**.

Copy the bucket name to `deploy-notes.txt` as `S3_BUCKET=motorola-uploads-prod`.

### A6. IAM role so EC2 can read/write S3

We'll attach this role to the EC2 server in step A8, so the server picks up S3 permissions automatically — no access keys to leak.

1. Search bar → **IAM** → left sidebar → **Roles** → **Create role**.
2. **Trusted entity type:** AWS service.
3. **Use case:** EC2 → **Next**.
4. **Add permissions:** skip (we'll add inline policy after).
5. **Role name:** `motorola-ec2-role`.
6. **Create role**.
7. Click into the new role → **Add permissions** → **Create inline policy** → click **JSON** tab → paste:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": [
         "s3:PutObject",
         "s3:GetObject",
         "s3:DeleteObject",
         "s3:ListBucket"
       ],
       "Resource": [
         "arn:aws:s3:::motorola-uploads-prod",
         "arn:aws:s3:::motorola-uploads-prod/*"
       ]
     }]
   }
   ```
   (Replace bucket name if you used a different one.)
8. **Next** → policy name: `motorola-s3-access` → **Create policy**.

### A7. Qdrant Cloud — create cluster

1. https://cloud.qdrant.io → log in.
2. **Clusters** → **Create**.
3. Provider: AWS. Region: **ap-south-1**.
4. Tier: **Free** (1 GB) for now — upgrade later if needed.
5. Name: `motorola-prod`.
6. **Create**.

Wait ~2 min. When ready:
- Click the cluster → **Cluster URL** at the top. Paste into `deploy-notes.txt` as `QDRANT_URL=https://...`.
- **Access management** → **API keys** → **Create** → give it a name like `motorola-backend` → copy the secret. **You will only see it once.** Paste into `deploy-notes.txt` as `QDRANT_API_KEY=...`.

### A8. Launch the EC2 server

1. Search bar → **EC2** → top right **Launch instance**.
2. **Name:** `motorola-api`.
3. **Application and OS Images:** click "Ubuntu" → pick **Ubuntu Server 22.04 LTS (HVM), SSD Volume Type, 64-bit (x86)** Free tier eligible-or-not doesn't matter.
4. **Instance type:** **t3.medium**.
5. **Key pair (login):** Create new key pair.
   - Name: `motorola-key`.
   - Type: RSA. Format: `.pem`.
   - **Create key pair** → it downloads `motorola-key.pem` to your laptop. **Move it somewhere safe** — you only get it once. On Windows put it in `C:\Users\you\.ssh\motorola-key.pem`.
6. **Network settings** → **Edit**:
   - VPC: default.
   - Subnet: any one of the default public subnets.
   - Auto-assign public IP: **Enable**.
   - Firewall: **Select existing security group** → pick `motorola-backend-sg`.
7. **Configure storage:** 30 GiB gp3.
8. **Advanced details** (scroll down, expand):
   - IAM instance profile: **`motorola-ec2-role`** (the role from A6).
   - Detailed CloudWatch monitoring: Enable.
9. Right sidebar → **Launch instance**.

Wait ~1 min. Click **View all instances**. When state is "Running" + status check is "2/2 checks passed":
- Click the instance → copy **Public IPv4 address**. Paste into `deploy-notes.txt` as `EC2_IP=...`.

### A9. SSH into EC2

Open **Git Bash** (Windows) or Terminal (Mac/Linux) on your laptop:

```bash
# Lock down the key file — required by SSH
chmod 400 /c/Users/you/.ssh/motorola-key.pem    # adjust path

# Connect
ssh -i /c/Users/you/.ssh/motorola-key.pem ubuntu@<EC2_IP>
```

When asked "Are you sure you want to continue connecting?" → type `yes`. You should now be on the server, prompt looks like `ubuntu@ip-172-...$`.

### A10. Install Node, nginx, pm2, PostgreSQL client

Paste this whole block into the EC2 SSH session:

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs build-essential git nginx postgresql-client unzip
sudo npm install -g pm2
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install
node -v && npm -v && pm2 -v
```

Last line should print three version numbers.

### A11. Clone the repo and install dependencies

```bash
cd /home/ubuntu
git clone https://github.com/Schbang-Labs/motorola-sales-training.git
cd motorola-sales-training/backend
npm ci
```

`npm ci` takes 1-2 min.

### A12. Create the `.env` file

Still on EC2:

```bash
nano /home/ubuntu/motorola-sales-training/backend/.env
```

Paste this — **replacing the placeholders with values from your `deploy-notes.txt`**:

```env
NODE_ENV=production
PORT=4000

FRONTEND_ORIGIN=https://motorola-app.schbanglabs.com
COOKIE_DOMAIN=.schbanglabs.com

DATABASE_URL=postgresql://motoadmin:DB_PASSWORD@motorola-db.xyz123.ap-south-1.rds.amazonaws.com:5432/motorola

JWT_SECRET=PASTE_A_LONG_RANDOM_STRING_HERE
JWT_EXPIRES_IN=24h

OPENROUTER_API_KEY=sk-or-v1-...

QDRANT_URL=https://xxxxx.qdrant.io
QDRANT_API_KEY=...
QDRANT_COLLECTION=motorola_kb

REDIS_URL=redis://master.motorola-redis.xyz.cache.amazonaws.com:6379

RETRIEVAL_MIN_TOP_SCORE=0.40
RETRIEVAL_MIN_CHUNKS=2
RETRIEVAL_CHUNK_THRESHOLD=0.30
RATE_LIMIT_PER_MINUTE=20

S3_BUCKET=motorola-uploads-prod
S3_REGION=ap-south-1

ADMIN_SEED_EMAIL=admin@motorola.example.com
ADMIN_SEED_PASSWORD=PickASecureAdminPassword!

WHATSAPP_PHONE_ID=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=change-this-to-a-random-string
```

To generate `JWT_SECRET`, run this in another local terminal:
```bash
openssl rand -hex 32
```
Copy the 64-character output into the `JWT_SECRET=` line.

Save: `Ctrl+O`, `Enter`, `Ctrl+X`.

### A13. STOP — if you have existing local data, do Part E now, then come back

Otherwise continue:

```bash
cd /home/ubuntu/motorola-sales-training/backend
npx prisma generate
npx prisma migrate deploy
npm run seed
npm run build
```

If `prisma migrate deploy` fails with "can't reach database", your security group is wrong. Re-check A2 (the self-referencing 5432 rule).

### A14. Start the API with pm2

```bash
pm2 start dist/server.js --name motorola-api
pm2 save
pm2 startup
```

`pm2 startup` prints a `sudo env PATH=...` command. **Copy that command and run it.** It registers pm2 as a system service so the API auto-restarts after reboots.

Verify:
```bash
curl http://localhost:4000/health
# {"ok":true,"env":"production","service":"motorola-backend"}
```

### A15. Point DNS at the EC2 box

Go to your domain registrar (or Route 53). Add an **A record**:
- Name: `api`
- Type: `A`
- Value: your `EC2_IP`
- TTL: 300

Wait 2-5 min, then test from your laptop:
```bash
ping motorola-api.schbanglabs.com
```
The IP that responds should be your EC2 IP.

### A16. Nginx reverse proxy

Back on EC2:

```bash
sudo nano /etc/nginx/sites-available/motorola-api
```

Paste (replace the domain):
```nginx
server {
    listen 80;
    server_name motorola-api.schbanglabs.com;
    client_max_body_size 50M;

    location / {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

Save (`Ctrl+O`, `Enter`, `Ctrl+X`), then:

```bash
sudo ln -s /etc/nginx/sites-available/motorola-api /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t            # should say "syntax ok" + "test successful"
sudo systemctl reload nginx
```

Test from your laptop:
```bash
curl http://motorola-api.schbanglabs.com/health
```

### A17. Add HTTPS with Let's Encrypt

On EC2:
```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d motorola-api.schbanglabs.com
```

When asked:
- Email: type yours (used for cert expiry warnings).
- Agree to ToS: Y.
- Newsletter: N.
- Redirect HTTP → HTTPS: **2** (yes, redirect).

Verify:
```bash
curl https://motorola-api.schbanglabs.com/health
```

Should return the same JSON over HTTPS. **Backend is live.**

---

# Part B — Vercel frontend

### B1. Push the repo (already done if you followed earlier steps)

GitHub: `Schbang-Labs/motorola-sales-training` — main branch.

### B2. Import to Vercel

1. https://vercel.com/new → search GitHub orgs → pick `Schbang-Labs/motorola-sales-training` → **Import**.
2. **Configure project:**
   - **Project Name:** `motorola-sales` (or whatever).
   - **Framework Preset:** Next.js (auto).
   - **Root Directory:** click **Edit** → choose **`frontend`** ← **critical, this repo is a monorepo**.
   - **Build and Output Settings:** leave defaults.
3. **Environment Variables** — click **Add**:
   - Name: `NEXT_PUBLIC_API_BASE_URL`
   - Value: `https://motorola-api.schbanglabs.com`
   - Apply to: Production, Preview, Development (all three).
4. Click **Deploy**.

Build runs for ~2 min. When done, Vercel shows a confetti screen and a URL like `motorola-sales.vercel.app`.

Click **Continue to Dashboard**.

### B3. Add the custom domain

1. Inside the project → **Settings** → **Domains**.
2. Type `motorola-app.schbanglabs.com` → **Add**.
3. Vercel shows a CNAME record (something like `cname.vercel-dns.com`). Copy it.
4. Go to your DNS provider → add a **CNAME record**:
   - Name: `app`
   - Value: `cname.vercel-dns.com` (whatever Vercel showed)
   - TTL: 300
5. Wait ~2 min. Back on Vercel, the domain status flips to **Valid Configuration**. SSL auto-provisions in 30-60 sec.

### B4. Verify

Open `https://motorola-app.schbanglabs.com` in your browser. You should see the landing page. **Don't try logging in yet** — backend CORS still needs the real frontend URL.

### B5. Fix backend CORS

The backend `.env` currently has `FRONTEND_ORIGIN=https://motorola-app.schbanglabs.com` — if you used a different domain, fix it now:

```bash
ssh -i /c/Users/you/.ssh/motorola-key.pem ubuntu@<EC2_IP>
nano /home/ubuntu/motorola-sales-training/backend/.env
# Update FRONTEND_ORIGIN to match the live Vercel URL exactly
# (no trailing slash, correct https/http)
pm2 restart motorola-api
```

`COOKIE_DOMAIN=.schbanglabs.com` lets the login cookie work across both subdomains — required for login to stick.

### B6. (Optional) Lock down preview deployments

Vercel project → **Settings** → **Deployment Protection** → enable **Vercel Authentication** for "Preview deployments only". Now PR preview URLs require login — production stays public.

---

# Part C — Verify the full deploy

1. Open `https://motorola-app.schbanglabs.com` → click **Sign in**.
2. Email: the `ADMIN_SEED_EMAIL` from `.env`. Password: `ADMIN_SEED_PASSWORD`.
3. After login → **Admin → Modules** → click **Upload a PDF**. Pick a small Motorola product PDF.
4. Wait 30-60 sec — ingestion runs.
5. Open the module → confirm sections + quiz appeared.
6. **Admin → Bot tester** → ask "tell me about Edge 70 Pro" (or whatever product you uploaded) → bot answers with cited chunks.
7. **Admin → Users** → create a test user with your real phone number → if WhatsApp is wired, click "Ping me" → real WhatsApp message arrives.

If any step fails, see Troubleshooting.

---

# Part E — Migrate your existing local data

**Do this BETWEEN A12 and A13** (after `.env` is configured, before migrations + seed run on the empty RDS).

You have local data: admin user, modules, sections, quizzes, user progress in local Postgres; embedded vectors in local Qdrant; uploaded PDFs in `backend/uploads/`. We'll move all three.

### E1. Dump local Postgres

On your **local laptop** (not EC2). Open Git Bash, in the project root:

```bash
# Dump from your docker postgres
docker exec motorola-postgres pg_dump -U motorola -d motorola \
  --no-owner --no-privileges --format=custom > motorola-local.dump

ls -la motorola-local.dump
# should be at least a few hundred KB
```

Copy the dump to EC2:
```bash
scp -i /c/Users/you/.ssh/motorola-key.pem motorola-local.dump ubuntu@<EC2_IP>:/home/ubuntu/
```

### E2. Restore to RDS

SSH to EC2:
```bash
ssh -i /c/Users/you/.ssh/motorola-key.pem ubuntu@<EC2_IP>
cd /home/ubuntu/motorola-sales-training/backend
```

Run the Prisma schema migrations first (creates empty tables):
```bash
npx prisma generate
npx prisma migrate deploy
```

Then load data on top of the schema:
```bash
pg_restore --data-only --no-owner --no-privileges --disable-triggers \
  -d "postgresql://motoadmin:DB_PASSWORD@motorola-db.xyz.ap-south-1.rds.amazonaws.com:5432/motorola" \
  /home/ubuntu/motorola-local.dump
```

(Paste the full DATABASE_URL from your notes — easier than typing.)

You'll see some warnings about "already exists" — ignore them. Verify:
```bash
psql "postgresql://motoadmin:DB_PASSWORD@motorola-db.xyz.ap-south-1.rds.amazonaws.com:5432/motorola" -c '
  SELECT
    (SELECT COUNT(*) FROM "Admin") AS admins,
    (SELECT COUNT(*) FROM "Module") AS modules,
    (SELECT COUNT(*) FROM "User") AS users,
    (SELECT COUNT(*) FROM "Progress") AS progress;'
```

Counts should match your local DB.

**Now SKIP `npm run seed` in step A13** — your dump has the admin row; re-seeding will fail.

Build + start:
```bash
npm run build
pm2 start dist/server.js --name motorola-api
pm2 save
pm2 startup    # follow the printed command
```

### E3. Move uploaded PDFs to S3

Back on your **local laptop**. Configure AWS CLI:
```bash
aws configure
```
- AWS Access Key ID: from IAM → Users → your user → Security credentials → Create access key. (Or use temporary creds if your org uses SSO.)
- AWS Secret Access Key: the matching secret.
- Region: `ap-south-1`.
- Output format: `json`.

Then sync:
```bash
aws s3 sync ./backend/uploads s3://motorola-uploads-prod/uploads/
```

It uploads every file under `backend/uploads/`. If you ingested 5 PDFs locally, 5 files appear in the bucket under the `uploads/` prefix.

Now fix the `sourceUrl` references in the DB. SSH back to EC2:

```bash
psql "postgresql://motoadmin:DB_PASSWORD@motorola-db.xyz.ap-south-1.rds.amazonaws.com:5432/motorola"
```

In the psql prompt, first check what the URLs look like:
```sql
SELECT id, "sourceUrl" FROM "Module" LIMIT 5;
```

If they look like `./uploads/abc.pdf` or `/home/.../uploads/abc.pdf`, rewrite them. Replace `OLD_PREFIX` with whatever yours actually start with:
```sql
UPDATE "Module"
SET "sourceUrl" = REPLACE("sourceUrl", './uploads/', 's3://motorola-uploads-prod/uploads/');
```

Exit psql:
```sql
\q
```

### E4. Move Qdrant vectors

Two options. **Option A (recommended)** preserves your embeddings, costs $0 in OpenAI fees:

On your **local laptop** (with local Qdrant running on `localhost:6333`):

```bash
# 1. Tell local Qdrant to make a snapshot
curl -X POST "http://localhost:6333/collections/motorola_kb/snapshots"
```
Response looks like:
```json
{"result":{"name":"motorola_kb-1234-...snapshot","creation_time":...},"status":"ok"}
```

Copy that `name` value. Then download the file:
```bash
curl -o motorola_kb.snapshot \
  "http://localhost:6333/collections/motorola_kb/snapshots/motorola_kb-1234-...snapshot"
```

Now create the empty collection in Qdrant Cloud first (otherwise upload fails):
```bash
curl -X PUT "https://xxxxx.qdrant.io/collections/motorola_kb" \
  -H "api-key: YOUR_QDRANT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "vectors": { "size": 1536, "distance": "Cosine" }
  }'
```

Upload the snapshot:
```bash
curl -X POST \
  "https://xxxxx.qdrant.io/collections/motorola_kb/snapshots/upload?priority=snapshot" \
  -H "api-key: YOUR_QDRANT_API_KEY" \
  -F "snapshot=@motorola_kb.snapshot"
```

Verify in the Qdrant Cloud dashboard → Collections → motorola_kb → points count > 0.

**Option B — re-ingest from scratch:** skip the snapshot, log in as admin after deploy, re-upload each PDF through the UI. Costs a few cents in embedding fees. **Don't pick this if you've manually edited any module text** — re-ingestion regenerates sections + quizzes.

### E5. Verify

After steps E1-E4 done, finish A14 onwards (nginx, HTTPS, DNS) if you haven't yet, then do **Part C** verification. You should be able to log in with your **existing** admin password (E2 preserved the hash) and see all your local modules.

---

# Part D — After-deploy operations

### Push a new code version
On your laptop, push to `main`. Frontend redeploys automatically. Backend needs:
```bash
ssh -i /c/Users/you/.ssh/motorola-key.pem ubuntu@<EC2_IP>
cd /home/ubuntu/motorola-sales-training
git pull
cd backend
npm ci
npx prisma migrate deploy
npm run build
pm2 restart motorola-api
```

### Tail backend logs
```bash
pm2 logs motorola-api --lines 200
pm2 monit       # live dashboard, Ctrl+C to exit
```

### Backups
- **RDS:** daily automated snapshots, 7-day retention (set in A3). Take a manual snapshot before scary changes: RDS → motorola-db → Actions → Take snapshot.
- **S3:** versioning is on (A5). To recover a deleted file: S3 → bucket → object → Versions tab → restore.
- **Qdrant:** schedule weekly snapshots via cron. Example: add to EC2 `crontab -e`:
  ```
  0 3 * * 0 curl -X POST "https://xxxxx.qdrant.io/collections/motorola_kb/snapshots" -H "api-key: KEY" > /var/log/qdrant-snap.log 2>&1
  ```

### Rough monthly cost
| Resource | Cost |
|---|---|
| EC2 t3.medium 24/7 | ~ ₹2,800 |
| RDS db.t4g.medium Multi-AZ | ~ ₹6,500 |
| ElastiCache cache.t4g.small (1 replica) | ~ ₹2,200 |
| S3 + transfer (light traffic) | ~ ₹200 |
| Qdrant Cloud (1 GB free) | ₹0 |
| Misc data transfer | ~ ₹500 |
| **Total** | **~ ₹12,200/mo** |

Drop to ~₹6k by using single-AZ RDS + no Redis replica if HA isn't critical.

---

# Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| **CORS error in browser console** | `FRONTEND_ORIGIN` ≠ Vercel URL | Edit `.env`, exact match (https, no trailing slash), `pm2 restart motorola-api` |
| **Login works, page reload kicks you out** | Cookie not shared across subdomains | Set `COOKIE_DOMAIN=.schbanglabs.com` (note the leading dot), restart API |
| **`prisma migrate deploy` → "can't reach database"** | SG missing self-referencing Postgres rule | A2 step 8 — re-check the SG has a Postgres 5432 rule with source = the SG itself |
| **Ingestion times out, frontend shows 502** | nginx default timeout too short, or EC2 too small | `proxy_read_timeout 120s;` (already in A16), or upgrade EC2 to t3.large |
| **S3 "Access Denied" on upload** | Instance profile not attached, or policy missing | A8 step 8 — confirm `motorola-ec2-role` is attached. A6 — policy needs BOTH bucket ARN and `bucket/*` ARN |
| **Qdrant "collection not found"** | E4 didn't run, or wrong `QDRANT_COLLECTION` | First fresh ingestion auto-creates it. If migrating, do E4 Option A or B first. |
| **WhatsApp webhook → 403** | Verify token mismatch | Meta dashboard → callback URL: `https://api.../api/whatsapp/webhook`, token must equal `WHATSAPP_VERIFY_TOKEN` in `.env` |
| **`certbot --nginx` fails** | DNS A record not propagated yet | Wait 5 min, `ping motorola-api.schbanglabs.com`, IP must match EC2 |
| **SSH "Permission denied (publickey)"** | Wrong username or chmod | User is `ubuntu` (not `ec2-user`). `chmod 400 motorola-key.pem`. |
| **EC2 ran out of disk during npm install** | 20 GB too small | Stop EC2 → EBS Volume → Modify → bump to 40 GB → Reboot |
| **pm2 keeps restarting the API** | App crashes on boot — usually bad `.env` | `pm2 logs motorola-api --err` to see the error |
