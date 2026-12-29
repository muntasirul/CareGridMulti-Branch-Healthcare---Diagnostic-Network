# CareGrid — Multi-Branch Healthcare & Diagnostic Center Operations Platform

**CareGrid** is a full-stack healthcare and diagnostic operations web application designed for rapidly growing multi-branch clinics and diagnostic networks. It focuses deeply on real-world concurrency, clinical state integrity, real-time queue visibility, failure recovery, financial accuracy, and role-based data protection.

---

## Live Deployment (Vercel + Supabase PostgreSQL)

| Service | Live URL |
| :--- | :--- |
| **Live Web Application** | https://caregrid-web-chi.vercel.app |
| **Public Waiting-Room Kiosk** | https://caregrid-web-chi.vercel.app/kiosk/DHK-01 |
| **Backend REST API Base** | https://caregrid-api.vercel.app/api/v1/health |
| **Interactive Swagger / OpenAPI Docs** | https://caregrid-api.vercel.app/api/docs *(API host only; hidden from public frontend UI)* |
| **OpenAPI 3.0 JSON Spec** | https://caregrid-api.vercel.app/api/docs-json |
| **Database Schema & ERD** | [docs/ERD.md](./docs/ERD.md) |
| **Architecture & Business Explanation** | [docs/ARCHITECTURE_AND_BUSINESS_EXPLANATION.md](./docs/ARCHITECTURE_AND_BUSINESS_EXPLANATION.md) ([DOCX](./docs/CareGrid_Architecture_and_Business_Explanation.docx)) |

---

## Core Business Problems Addressed

1. **Double-Bookings & Unavailable Doctors**: Prevented via a PostgreSQL partial unique index (`uniq_active_doctor_slot`), transaction-scoped advisory locks (`pg_advisory_xact_lock`), `Idempotency-Key` replay protection, and live computed availability slots.
2. **Doctor Schedule Disruptions**: One-action Emergency Schedule Override atomically flags impacted appointments `DISRUPTED`, computes alternative slots, alerts Reception over WebSockets, and queues patient SMS/In-App notifications via a transactional outbox.
3. **Waiting-Room Blindness & Missed Turns**: Real-time Socket.IO queue tokens with dynamic rolling consultation-time ETAs, missed-turn fair grace re-entry (`SKIPPED` → `WAITING`), and a privacy-safe public Waiting-Room TV Kiosk (`/kiosk/DHK-01`) exposing zero patient PHI.
4. **Diagnostic Sample Chaos, Undelivered Reports & Concurrent Edits**: Guarded lab state machine (`ORDERED` → `SAMPLE_COLLECTED` → `IN_TESTING` → `RESULT_ENTERED` → `UNDER_REVIEW` → `APPROVED_PUBLISHED` / `REJECTED_RETEST`), strict Pathologist separation of duties, Optimistic Concurrency Control (`version` + HTTP `409 Conflict` resolution UI), immutable `AuditLog` before/after diffs, and server-generated clinical PDF reports.
5. **Financial Reconciliation Errors**: Row-locked (`SELECT ... FOR UPDATE`) append-only `Invoice` + `PaymentTransaction` ledger supporting partial payments, role-capped discounts with mandatory justification, overpayment/over-refund rejection, and idempotent refunds.
6. **Cross-Branch Re-Registration & Executive Visibility**: Single global Patient MRN (`MRN-YYYY-XXXXXX`) recognized across all branches (`DHK-01`, `CTG-01`, `SYL-01`) + live SQL-aggregated branch-wise operational and financial analytics with Lab SLA tracking and CSV export.
7. **Production Attack Defenses & Privacy**: Strict Next.js CSP/HSTS/Frame/COOP/CORP headers, OpenAPI hidden from the public frontend UI, CSRF origin checks (`403`), stored XSS & prototype-pollution sanitization, `ParseUUIDPipe` SQLi/param guards, 256 KB body DoS caps (`413`), constant-time login with 5-attempt brute-force lockout (`429`), PHI `Cache-Control: no-store`, and WebSocket PHI room isolation.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Socket.IO Client, Recharts, Lucide Icons |
| **Backend** | NestJS 10 (TypeScript), REST API, OpenAPI 3.0 / Swagger, Socket.IO WebSockets, Helmet, Throttler, PDFKit |
| **Database & ORM** | PostgreSQL 16/17, Prisma ORM 6 (with custom SQL migrations & row/advisory locks) |
| **Testing** | Jest + Supertest against isolated real PostgreSQL test database (`caregrid_test`) |
| **Deployment** | Vercel (`apps/web`) + Render / Railway Docker (`apps/api`) + Neon / Supabase / Render PostgreSQL |

---

## Quick Start (Local Development)

### Option A: Zero-Setup Local Run (No Docker or local `psql` required)

CareGrid includes an automatic Embedded PostgreSQL 17 launcher for macOS/Linux/Windows.

```bash
# 1. Install all monorepo dependencies
npm install

# 2. Build shared domain package
npm run build:shared

# 3. Copy environment examples (already pre-configured for local dev)
cp .env.example apps/api/.env   # or keep provided local dev values

# 4. Initialize PostgreSQL, apply Prisma migrations (including partial unique index), and seed fictional data
npm run db:setup

# 5. Start PostgreSQL + NestJS API (port 4000) + Next.js Web App (port 3000)
npm run dev
```

### Option B: Run with Docker Compose PostgreSQL

```bash
docker compose up -d postgres
npm install
npm run build:shared
npm run db:generate
npm run db:migrate
npm run db:seed

# Run API and Web in separate terminals (or npm run dev:api & npm run dev:web)
npm run dev:api
npm run dev:web
```

### Local URLs

- **Web Application**: `http://localhost:3000`
- **Public Waiting-Room Kiosk**: `http://localhost:3000/kiosk/DHK-01` (also `CTG-01`, `SYL-01`)
- **REST API Base**: `http://localhost:4000/api/v1`
- **Interactive Swagger / OpenAPI Docs**: `http://localhost:4000/api/docs` (OpenAPI JSON at `http://localhost:4000/api/docs-json`)
- **Health Check**: `http://localhost:4000/api/v1/health`

---

## Demo Credentials (All Fictional Data)

All seeded demo accounts use the password **`CareGrid@2026`** (also available as 1-click sign-in cards on `/login`):

| Role | Email | Branch Scope | Suggested Demo Flows |
| :--- | :--- | :--- | :--- |
| **Patient** | `patient@caregrid.health` | Global (`MRN-2026-000101`) | View live queue card (`A-003`), book slots across branches, accept disruption reschedule, download cross-branch PDF lab reports |
| **Receptionist** | `reception@caregrid.health` | `DHK-01` (Global MRN lookup) | Search/register global patients (duplicate detection), check in booked/walk-in patients, call next, skip & grace re-queue, collect partial payments |
| **Doctor** | `doctor@caregrid.health` | `DHK-01` & `CTG-01` | Run chamber queue, inspect cross-branch chart, order diagnostic panels, trigger **Emergency Schedule Override** cascade |
| **Lab Tech** | `labtech@caregrid.health` | `DHK-01` | Collect samples (generate accession IDs), enter structured results on `LAB-2026-0004` (test **409 OCC Conflict** across two tabs), submit for review |
| **Pathologist** | `pathologist@caregrid.health` | `DHK-01` | Review `UNDER_REVIEW` order `LAB-2026-0003`, approve & publish official PDF (notifies patient) or reject for retest |
| **Super Admin** | `admin@caregrid.health` | All Branches | Inspect Multi-Branch Analytics, process refunds, inspect Before/After Audit Log diffs, simulate & retry failed Notification Outbox items |

*(Secondary Lab Tech for OCC testing: `labtech2@caregrid.health` • Chattogram Receptionist: `reception.ctg@caregrid.health`)*

---

## Running Automated Tests

Automated tests run against a real isolated PostgreSQL database (`caregrid_test`), resetting schema, applying migrations, seeding data, and verifying concurrency, OCC, state machines, billing locks, and security controls:

```bash
# Unit tests (diagnostic state machine rules)
npm run test:unit

# End-to-End integration & concurrency test suite (real PostgreSQL)
npm test

# Type-checking and full production builds
npm run typecheck
npm run build
```

Key behaviors verified automatically (2/2 unit tests + 13/13 E2E tests):
- **10 parallel competing bookings** for the exact same doctor/branch/slot → strictly **1** `201 Created` and **9** `409 SLOT_ALREADY_BOOKED`.
- **`Idempotency-Key` replay** on booking & payments without duplicate records.
- **Refresh-token rotation & reuse-attack detection** revoking the full session family.
- **Doctor emergency schedule override cascade** atomically disrupting bookings, suggesting alternatives, and blocking new bookings in the override window.
- **Concurrent check-ins** generating unique monotonic tokens + **PHI-free Kiosk feed**.
- **Optimistic Concurrency Control (HTTP 409)** on concurrent lab result entry & patient profile edits + **Pathologist separation of duties** (`403` when Lab Tech attempts approval) + **PDF verification gate**.
- **Row-locked financial ledger** enforcing overpayment rejection, 15% receptionist discount cap, and over-refund rejection.
- **Cross-branch duplicate registration prevention**, **patient-to-patient privacy isolation (`403`)**, **outbox dead-letter recovery**, and **ACID mid-transaction rollback**.
- **Production attack defenses**: strict security & PHI `no-store` headers, SQLi/malformed UUID blocking (`400`), mass-assignment rejection (`400`), XSS sanitization preserving clinical inequalities, CSRF `Origin` mismatch blocking (`403`), weak-password rejection (`400`), 256 KB payload DoS cap (`413`), and 5-attempt brute-force lockout (`429`).

---

## Documentation & Submission Artifacts

- **Database Schema & ERD**: [docs/ERD.md](./docs/ERD.md)
- **Architectural & Business Explanation (Google Doc Ready)**: [docs/ARCHITECTURE_AND_BUSINESS_EXPLANATION.md](./docs/ARCHITECTURE_AND_BUSINESS_EXPLANATION.md)
- **Vercel + Render / Neon Deployment Guide**: [docs/DEPLOY_VERCEL.md](./docs/DEPLOY_VERCEL.md)
- **OpenAPI / Swagger Interactive Reference**: Served live at `/api/docs` (JSON at `/api/docs-json`, importable directly into Postman).
- **Deployment Configurations**: `apps/api/Dockerfile`, `render.yaml`, `apps/web/vercel.json`, and `docker-compose.yml`.
