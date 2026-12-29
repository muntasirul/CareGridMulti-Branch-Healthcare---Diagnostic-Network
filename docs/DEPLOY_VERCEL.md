# Deploying CareGrid to Production (Vercel + Render / Neon PostgreSQL)

CareGrid is structured as a monorepo (`apps/web` Next.js 15 + `apps/api` NestJS 10 + `packages/shared` + PostgreSQL 16/17). Follow these 3 steps for a clean, production-grade deployment with first-party `HttpOnly` refresh cookies and automatic database migrations + demo seeding.

---

## Step 1 — Deploy Backend API & PostgreSQL (Render Blueprint — ~2 min)

Option 1 (Fastest — includes Managed PostgreSQL automatically via `render.yaml`):
1. Go to [Render Dashboard](https://dashboard.render.com/) → **New + → Blueprint**.
2. Connect GitHub repository: `muntasirul/CareGridMulti-Branch-Healthcare---Diagnostic-Network`.
3. Render automatically reads [render.yaml](../render.yaml) and provisions:
   - **`caregrid-db`** (Managed PostgreSQL)
   - **`caregrid-api`** (Dockerized NestJS API + Swagger + Socket.IO)
4. On first container startup, `apps/api/Dockerfile` automatically runs:
   1. `prisma migrate deploy` (creates all 20 tables + partial unique index `uniq_active_doctor_slot`)
   2. `node apps/api/dist/prisma/seed.js` (idempotent seed of 3 branches, 6 doctors, 6 demo roles, live queue, lab orders, invoices — safe no-op on subsequent restarts)
   3. `node apps/api/dist/src/main.js`
5. Copy your live Render API URL, e.g.:
   `https://caregrid-api.onrender.com`

*(Option 2 — Neon / Supabase PostgreSQL: Create a free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com), deploy `apps/api` as a Docker Web Service on Render or Railway, and set `DATABASE_URL` to your Neon/Supabase connection string with `?sslmode=require`.)*

---

## Step 2 — Deploy Frontend Web App to Vercel (~1 min)

1. Go to [Vercel Dashboard](https://vercel.com/new) → **Import Git Repository** → select `CareGridMulti-Branch-Healthcare---Diagnostic-Network`.
2. **Framework Preset**: `Next.js` (auto-detected).
3. **Root Directory**: Click **Edit** and select **`apps/web`** (important for monorepo builds; Vercel will automatically use `apps/web/vercel.json`).
4. Add these **3 Environment Variables** in Vercel:

| Variable | Value | Why |
| :--- | :--- | :--- |
| `BACKEND_URL` | `https://caregrid-api.onrender.com` *(your live API URL)* | Enables Next.js same-origin rewrites (`/api/v1/*` and `/api/docs/*`) so `HttpOnly` refresh cookies stay **first-party** in Safari/Chrome |
| `NEXT_PUBLIC_API_URL` | `/api/v1` | Routes all browser REST & PDF requests through the same-origin Vercel proxy |
| `NEXT_PUBLIC_WS_URL` | `https://caregrid-api.onrender.com` *(your live API URL)* | Connects Socket.IO WebSockets directly with JWT Bearer handshake auth |

5. Click **Deploy** and copy your live Vercel URL, e.g.:
   `https://caregrid-healthcare.vercel.app`

---

## Step 3 — Lock Production CORS on Render

1. Open your `caregrid-api` service on Render → **Environment**.
2. Set `CORS_ORIGIN` to your exact Vercel URL (comma-separated if you also want custom domain):
   `https://caregrid-healthcare.vercel.app`
3. Ensure `COOKIE_SECURE=true` and `COOKIE_SAMESITE=lax` (already pre-set in `render.yaml`).
4. Save changes (Render restarts in ~15 seconds).

---

## Step 4 — Smoke-Test Live Production Deployment

Verify these 5 live URLs on your Vercel domain:
1. `https://<your-app>.vercel.app/api/v1/health` → returns `{ "status": "ok", "database": "connected" }`
2. `https://<your-app>.vercel.app/api/docs` → opens interactive OpenAPI / Swagger UI
3. `https://<your-app>.vercel.app` → Mayo Clinic–styled homepage with live doctors & diagnostic catalog loaded from PostgreSQL
4. `https://<your-app>.vercel.app/kiosk/DHK-01` → live dark-mode waiting-room display (`LIVE` indicator)
5. `https://<your-app>.vercel.app/login` → click **Log In** for Patient, Receptionist, Doctor, Lab Tech, Pathologist, or Super Admin (`CareGrid@2026`), reload the page (confirms first-party `HttpOnly` refresh cookie rotation works seamlessly!).
