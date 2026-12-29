# CareGrid — Multi-Branch Healthcare & Diagnostic Operations Platform

**Engineering Explanation, Architecture & Business Analysis**

| Deliverable | Reference |
| :--- | :--- |
| **GitHub Repository** | [github.com/muntasirul/CareGridMulti-Branch-Healthcare---Diagnostic-Network](https://github.com/muntasirul/CareGridMulti-Branch-Healthcare---Diagnostic-Network) |
| **Live Web Application** | [caregrid-web-chi.vercel.app](https://caregrid-web-chi.vercel.app) |
| **Backend API Base** | [caregrid-api.vercel.app/api/v1](https://caregrid-api.vercel.app/api/v1/health) |
| **OpenAPI / Swagger Reference** | [caregrid-api.vercel.app/api/docs](https://caregrid-api.vercel.app/api/docs) *(API-only; intentionally hidden from the patient & staff UI)* |
| **Database Schema & ERD** | [docs/ERD.md](https://github.com/muntasirul/CareGridMulti-Branch-Healthcare---Diagnostic-Network/blob/main/docs/ERD.md) |
| **Tech Stack** | Next.js 15.5.31 (App Router, TypeScript, Tailwind) • NestJS 10 (REST + Socket.IO) • Supabase PostgreSQL 17 + Prisma 6 |
| **Demo Accounts Password** | `CareGrid@2026` *(Fictional data; 1-click sign-in cards available on `/login` for all 6 roles)* |
| **Automated Verification & CI/CD** | `2/2` unit + `13/13` real-PG E2E + `108/108` live SQA checks + 3-stage GitHub Actions CI/CD (`.github/workflows/ci-cd.yml`) |

---

## 1. Understanding of the Business Challenges

The healthcare and diagnostic center has outgrown manual operations—phone calls, spreadsheets, paper registers, and disconnected branch databases. Scaling across multiple locations, dozens of physicians, and thousands of monthly patients has turned everyday workflows into **concurrency, coordination, data-integrity, and privacy failures**:

- **Scheduling and Availability Breakdown**: Patients cannot rely on doctor availability before traveling, and simultaneous manual bookings produce double-booked appointment slots.
- **Waiting-Room Blindness**: Front-desk receptionists spend peak hours answering repetitive queue-position questions, while patients who step out briefly miss their turn with no way to track progress remotely.
- **Uncontrolled Schedule Disruptions**: Emergency doctor schedule changes create operational chaos as receptionists manually phone affected patients one by one.
- **Diagnostic Lab Bottlenecks and Undelivered Reports**: Specimens lack traceable lifecycle visibility, authorized pathologists lack a formal verification gate, completed reports go undelivered, and patients must revisit branches physically to retrieve historical reports.
- **Concurrent Edits and Missing Accountability**: Multiple employees editing the same patient or diagnostic record unintentionally overwrite each other's work with no immutable audit trail showing who changed what or why.
- **Financial Reconciliation Complexity**: Consultation fees, multi-test diagnostic bills, role-sensitive discounts, partial payments, outstanding receivables, and refunds are error-prone to reconcile manually.
- **Fragmented Multi-Branch Identity and Privacy Risk**: Patients visiting another branch must re-register, breaking longitudinal clinical history, while growing staff counts increase the risk of unauthorized access to Protected Health Information (PHI).

---

## 2. Problems Identified and Prioritized

Rather than building a wide set of shallow CRUD features (such as pharmacy stock, payroll, or HR), engineering effort was concentrated on the **four highest-impact operational pillars** backed by **cross-cutting security and data integrity**:

| Priority | Operational Pillar | Why Prioritized |
| :--- | :--- | :--- |
| **P0** | **Unified Global Patient MRN, Concurrency-Safe Slot Booking & Emergency Disruption Cascade** | Eliminates double-bookings, cross-branch re-registration, wasted patient travel, and manual disruption phone trees. |
| **P0** | **Real-Time Consultation Queue, Rolling ETA & Privacy-Safe Waiting-Room Board** | Removes front-desk bottlenecks and missed appointments while protecting patient identity on public waiting-room screens. |
| **P0** | **Diagnostic Sample Lifecycle, Dual-Control Verification, Optimistic Locking & PDF Vault** | Enforces clinical safety (no unapproved results leaked to patients), stops silent simultaneous overwrites (`409 Conflict`), and gives patients permanent cross-branch PDF access. |
| **P1** | **Row-Locked Financial Ledger & Live Multi-Branch Executive Analytics** | Replaces error-prone billing spreadsheets with ACID partial payments, discounts, refunds, and real-time branch-wise scorecards. |
| **P0 (Cross-Cutting)** | **Zero-Trust RBAC, Patient Ownership Isolation, Attack Defenses, Audit Trail & Transactional Outbox** | Guarantees privacy, accountability ("who changed what and why"), resilience against external gateway failures, and defense against web attacks. |

---

## 3. Proposed Solution and Reasoning

**CareGrid** is a full-stack TypeScript monorepo (`packages/shared`, `apps/api`, `apps/web`) engineered around server-enforced clinical and financial invariants:

- **Unified Frontend (`apps/web`, Next.js 15.5.31 App Router)**: Delivers six focused role-based workspaces (**Patient Portal**, **Reception & Queue Desk**, **Doctor Console**, **Diagnostics & Pathology Workbench**, **Billing Ledger**, and **Executive Analytics, Audit & Outbox Hub**), a redesigned light-clinical **Waiting-Room TV Kiosk** (`/kiosk/[branchCode]`), custom Mayo Clinic `404`/error boundaries, and live signed-in profile headers across public and portal routes. Every screen follows one unified US academic medical center design system inspired by Mayo Clinic—pure clinical surfaces, serif headings, tabular monospace numerals, and zero visual clutter.
- **Modular Backend API & Adaptive Real-Time Sync (`apps/api`, NestJS 10 + Socket.IO)**: Enforces all scheduling locks, state machines, Optimistic Concurrency Control checks, billing math, PDF report generation (PDFKit), RBAC, and attack defenses strictly on the server. Automatically uses Socket.IO on stateful hosts and switches transparently to visibility-aware **Live HTTP Sync** (20-second cycle + instant focus/online refresh) on Vercel serverless functions—eliminating stuck `Reconnecting` badges and console noise.
- **Cloud-Managed Relational System of Record (Supabase PostgreSQL 17 + Prisma 6)**: Selected for strict ACID transactions, row-level locks (`FOR UPDATE` / `SKIP LOCKED`), transaction-scoped advisory locks, and conditional partial unique indexes. Deployed live on Vercel + Supabase (`POSTGRES_PRISMA_URL` / `POSTGRES_URL_NON_POOLING` auto-detection) across all 20 relational tables.

---

## 4. Important Technical and Architectural Decisions

### A. Defense-in-Depth Double-Booking Prevention
- **Decision**: Slot booking acquires `pg_advisory_xact_lock(hashtext(doctorId:branchId:slotStart))` inside a PostgreSQL transaction and is further protected by a database partial unique index:
  ```sql
  CREATE UNIQUE INDEX uniq_active_doctor_slot
  ON appointments (doctor_id, branch_id, slot_start)
  WHERE status IN ('BOOKED', 'CHECKED_IN', 'IN_CONSULTATION');
  ```
  Combined with an `Idempotency-Key` interceptor on `POST` bookings and payments.
- **Benefits**: Guarantees strictly one winner under concurrent multi-node traffic while allowing cancelled or disrupted slots to reopen cleanly. Network retries and double-clicks replay the original response without creating duplicates.
- **Trade-off**: Serializes competing bookings on the exact same slot key for a few milliseconds, which is negligible and required for correctness.

### B. Optimistic Concurrency Control (`version` + HTTP `409`) for Simultaneous Edits
- **Decision**: Mutable clinical records (`DiagnosticOrder`, `Patient`, `Appointment`, `Invoice`) carry an integer `version` column. Updates execute conditionally (`WHERE id = $1 AND version = $2`). Stale writes receive `409 OPTIMISTIC_LOCK_CONFLICT` containing the latest server record and last editor metadata, opening a side-by-side Conflict Resolution Modal in the UI.
- **Benefits**: Prevents silent overwrites across concurrent staff tabs without holding long-lived pessimistic database locks while a technician types values.
- **Trade-off**: Under true simultaneous edits, the second editor must inspect the diff, reload the latest version, and reapply intended updates.

### C. Transactional Outbox Pattern for Notifications (`FOR UPDATE SKIP LOCKED`)
- **Decision**: Booking confirmations, disruption notices, consultation follow-ups, and verified-report alerts write `NotificationOutbox` rows inside the **same database transaction** as the clinical mutation. A background worker polls pending items using `SELECT ... FOR UPDATE SKIP LOCKED`, retries transient outages with exponential backoff, isolates exhausted deliveries as `FAILED` (dead-letter), and exposes 1-click Admin retry.
- **Benefits**: An SMS or email gateway outage never breaks or rolls back a patient booking or lab publication, and multiple API instances cannot double-send messages.
- **Trade-off**: Introduces 1–3 seconds of asynchronous dispatch latency for SMS/Email; time-critical queue and disruption alerts also push instantaneously over Socket.IO after commit.

### D. Row-Locked Append-Only Financial Ledger
- **Decision**: Payments and refunds never overwrite historical receipts. Every transaction locks the target `Invoice` row (`SELECT ... FOR UPDATE`), validates business invariants (`payment ≤ balanceDue`, `refund ≤ paidAmount − refundedAmount`, Receptionist discount ≤ 15%), appends an immutable `PaymentTransaction` guarded by `idempotency_key`, recalculates totals, and logs an `AuditLog` entry atomically.
- **Benefits**: Eliminates negative balances, double-charges on unstable clinic Wi-Fi, and manual reconciliation discrepancies.
- **Trade-off**: Serializes simultaneous counter transactions on the same invoice (a rare edge case where strict ordering is mandatory).

### E. Multi-Layered Security, Privacy Isolation & Attack Defenses
- **Authentication & Session Integrity**: Short-lived JWT Access Tokens (15 min, held strictly in browser memory to limit XSS exposure) paired with SHA-256 hashed rotating `HttpOnly` Refresh Cookies and **token-family reuse detection**—replaying an already-rotated cookie immediately revokes the entire session family and writes a security audit event. On Vercel, Next.js same-origin rewrites (`/api/v1/*`) keep cookies first-party across Safari and Chrome.
- **Active Web Attack Defenses**:
  - **Browser & Transport Hardening**: Strict Next.js `Content-Security-Policy`, `Strict-Transport-Security` (2-year preload), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy`, disabled `X-Powered-By`, and `Cache-Control: no-store` on all `/api/v1/*` PHI responses so shared workstations never cache patient records.
  - **Hidden API Surface on Frontend**: OpenAPI/Swagger links and `/api/docs` proxy routes are completely excluded from the public frontend domain.
  - **CSRF, XSS, Injection & DoS Protection**: `CsrfOriginMiddleware` blocks cross-site and `Origin: null` state-changing requests (`403 CSRF_ORIGIN_MISMATCH`); `SanitizeInputPipe` strips null bytes, script/HTML tags, and prototype-pollution keys while preserving legitimate clinical expressions (such as `LDL < 100`); `ParseUUIDPipe` rejects malformed/SQLi route parameters (`400`); global `ValidationPipe` (`forbidNonWhitelisted`) blocks mass assignment; 256 KB body limits defend against payload DoS (`413`).
  - **Brute-Force & Enumeration Defense**: Constant-time dummy bcrypt checks prevent email timing enumeration; 5 consecutive failed logins trigger a 15-minute lockout (`429 ACCOUNT_TEMPORARILY_LOCKED`) recorded in `AuditLog`, layered atop per-route NestJS rate throttling and Vercel platform DDoS protection.
  - **Role & WebSocket PHI Isolation**: Server-side ownership checks isolate patient records (`403`), Lab Techs cannot approve or publish reports (`403`), patients cannot view unapproved values or PDFs (`403`), public kiosks strip all patient PHI, and Socket.IO staff queue rooms reject `PATIENT` subscriptions.

### F. Versioned REST API + Adaptive Real-Time Sync Over GraphQL
- **Decision**: Implemented a versioned REST API (`/api/v1/*`) paired with adaptive real-time synchronization (Socket.IO on stateful servers + automatic visibility-aware Live HTTP Sync on Vercel serverless functions) rather than GraphQL.
- **Benefits**: Direct alignment with HTTP concurrency and idempotency semantics (`409 Conflict`, `Idempotency-Key`, `X-Correlation-Id`), native binary streaming for clinical PDFs (`application/pdf`), predictable per-route RBAC and throttling without GraphQL query-depth DoS risk, and reliable live updates on serverless platforms without stuck `Reconnecting` states.
- **Trade-off**: Composite portals fetch independent resources in parallel via `Promise.all` rather than a single dynamic projection query.

### G. Real-Browser Chrome SQA Audit & 3-Stage GitHub Actions CI/CD Pipeline
- **3-Stage CI/CD (`.github/workflows/ci-cd.yml`)**: Stage 1 runs monorepo TypeScript checks, Next.js `15.5.31` (CVE-patched) builds, unit tests (`2/2`), and a zero-OpenAPI-in-UI policy gate; Stage 2 spins up PostgreSQL 17 to execute all 13 concurrency/clinical/billing/security E2E tests and boots built API (`PORT=4000`) & Web (`PORT=3000`) servers for the **108-check Full-Stack SQA suite** (`scripts/sqa-smoke.mjs`) with automatic log diagnostics on failure; Stage 3 verifies live Vercel production HSTS, backend Swagger (`200`), hidden frontend `/api/docs` (`404`), `/favicon.ico` (`200`), and all `108/108` live production checks.
- **Chrome SQA Hardening**: Audited all 6 portals in real Chrome and resolved 9 defects—including Recharts bar chart rendering on `/admin` (explicit numeric mapping + `isAnimationActive={false}`), eliminating unauthenticated `401` (`/auth/refresh` session hint) and `404` (`/favicon.ico`) console noise, ~8× polling reduction, signed-in Home/Kiosk profile headers, non-wrapping kiosk tokens/buttons, clean diagnostic labels, and accessible form/ARIA attributes.

---

## 5. Business Assumptions and Trade-Offs

1. **Regional & Currency Defaults**: Seeded with three fictional campuses (`DHK-01` Dhaka Central, `CTG-01` Chattogram Bay, `SYL-01` Sylhet Green) and BDT pricing; branches, timezones, and currency formatting are data-driven.
2. **Global Patient Deduplication**: Normalized mobile phone number (and optional National ID) enforces a single global Patient MRN across branches. Production deployment would add SMS OTP verification or national health ID linking for identity merges.
3. **Fair Grace Re-Entry Queue Policy**: When a patient temporarily leaves the waiting room and is marked `SKIPPED`, returning places them behind the next 1 waiting patient (`priorityOrder` interpolation)—fair to those waiting while preventing lost visits.
4. **Financial Separation of Duties**: Receptionists are capped at 15% discounts with mandatory justification and cannot issue refunds; higher discounts and all refunds require `SUPER_ADMIN` approval.
5. **Simulated External Notification Gateways**: SMS/Email dispatch is simulated inside the live Transactional Outbox (with a built-in failure simulator) so evaluators can verify backoff, dead-letter isolation, and 1-click recovery without paid third-party credentials.

---

## 6. How CareGrid Addresses the Selected Business Challenges

| Business Challenge | CareGrid Solution | Automated Verification Proof |
| :--- | :--- | :--- |
| Double-booked appointment slots | `pg_advisory_xact_lock` + partial unique index + `Idempotency-Key` | E2E test: 10 parallel requests → 1 `201 Created`, 9 `409 SLOT_ALREADY_BOOKED` |
| Blind waiting room & missed turns | Live Socket.IO queue tokens, rolling ETA, grace re-entry, PHI-free `/kiosk/[branchCode]` | E2E test verifying monotonic tokens & zero PHI on kiosk feed |
| Emergency doctor schedule changes | Atomic Schedule Override Cascade flagging bookings, suggesting next slots & queuing alerts | E2E test confirming disruption cascade, slot blocking & 1-click recovery |
| Lab tracking, verification & report access | 7-state server state machine, accession IDs, Pathologist dual-control & official PDFKit vault | E2E test proving `403` on Lab Tech approval & unapproved PDF download |
| Simultaneous edits & audit accountability | `version` OCC (`409`) + side-by-side Conflict Resolution Modal + immutable before/after `AuditLog` | E2E test proving concurrent edit conflict on lab results & patient profiles |
| Billing errors, partial payments & refunds | Row-locked ACID `Invoice` + append-only `PaymentTransaction` ledger + discount caps | E2E test verifying overpayment, discount cap & over-refund rejections |
| Cross-branch duplicate registration | Global `MRN` registry with cross-branch phone lookup & duplicate rejection | E2E test returning `409 PATIENT_ALREADY_REGISTERED_GLOBALLY` with existing MRN |
| Management & SLA visibility | Live SQL-aggregated Multi-Branch Analytics, Lab SLA overdue tracking & CSV export | E2E test validating branch scorecards & date-range filtering |
| Privacy & web attack defense | RBAC, patient isolation, CSRF/XSS/SQLi/DoS/brute-force controls, Next `15.5.31` & strict CSP/HSTS | E2E Suite 10 (`13/13` E2E) + `108/108` Live Production SQA + 3-Stage GitHub Actions CI/CD |

---

## 7. Known Limitations and Potential Future Improvements

1. **Multi-Instance WebSocket Scaling**: Socket.IO currently runs in-process on a single NestJS server (and serverless cold instances do not hold persistent sockets). Production horizontal scaling should attach `@socket.io/redis-adapter` backed by managed Redis Pub/Sub or deploy the API tier on stateful containers (Dockerfile and `render.yaml` are included).
2. **Distributed Brute-Force & Rate-Limit Store**: Login lockout counters and throttler buckets currently reside in memory per instance. Moving both to Redis will enforce unified rate limits and lockouts across horizontally scaled regions.
3. **Signed PDF Archival in Object Storage**: Verified reports are rendered dynamically from locked database records. At high volume, approved PDFs should be generated once, cryptographically signed with an X.509 clinical certificate, and stored in encrypted S3/GCS buckets served via short-lived pre-signed URLs.
4. **Live Messaging & Dedicated Queue Infrastructure**: Connect the Transactional Outbox to BullMQ/Kafka and live SMS/Email providers (Twilio, SendGrid) with delivery webhooks.
5. **HL7 v2 / FHIR Lab Analyzer Integration**: Automated bidirectional ingestion from hematology and biochemistry analyzers would eliminate manual result transcription and further reduce turnaround time.
6. **Enhanced Compliance Controls**: Add KMS envelope encryption for sensitive PHI columns at rest, WORM archival for `AuditLog`, and mandatory TOTP multi-factor authentication for physicians, pathologists, and administrators.
