# CareGrid — Business Analysis, Architecture & Engineering Explanation

*(Formatted for direct import or copy-paste into the Google Doc submission deliverable.)*

---

## 1. Understanding of the Business Challenges

The healthcare and diagnostic center has crossed the inflection point where manual coordination (phone calls, spreadsheets, paper logs, and siloed branch records) actively degrades patient trust and staff productivity. Growth across multiple branches, dozens of physicians, and thousands of monthly visits has introduced **systemic coordination and integrity failures**, not merely missing UI screens:

1. **Scheduling & Availability Breakdown**: Patients cannot trust doctor availability before traveling long distances, and concurrent manual bookings create double-booked slots.
2. **Waiting-Room Uncertainty**: Reception desks act as human status monitors while anxious patients leave waiting rooms and lose their turns.
3. **Uncontrolled Disruption Ripple Effects**: When a physician faces an emergency, receptionists must manually call patients one by one—causing delayed notices and frustrated arrivals.
4. **Diagnostic Bottlenecks & Unverified Releases**: Lab samples lack traceable lifecycle state, authorized pathologists lack a dedicated sign-off gate, patients cannot access historical reports digitally across branches, and completed reports sit undelivered.
5. **Simultaneous Edits & Lack of Accountability**: Multiple staff editing the same patient or diagnostic record unintentionally overwrite each other's changes with no record of who changed what or why.
6. **Financial Leakage & Manual Reconciliation**: Handling consultation fees, multi-test lab orders, discounts, partial deposits, dues, and refunds manually invites math errors, double-charging, and delayed management reports.
7. **Fragmented Multi-Branch Identity & Privacy Risk**: Patients visiting another branch must re-register, longitudinal care history breaks, and growing staff access increases the risk of unauthorized PHI exposure.

---

## 2. Problems Identified & Prioritized

Rather than spreading engineering effort thin across shallow CRUD features (e.g., inventory, payroll, or marketing CMS), we prioritized the **four highest-leverage operational pillars** plus **cross-cutting security and data integrity**:

| Priority | Operational Pillar | Why Prioritized First |
| :--- | :--- | :--- |
| **P0** | **Unified Global Patient MRN, Concurrency-Safe Booking & Emergency Disruption Cascade** | Directly resolves double-booking, wasted travel, cross-branch re-registration, and manual phone-tree disruption chaos. |
| **P0** | **Real-Time Live Queue, Dynamic ETA & Privacy-Safe Waiting-Room Display** | Eliminates front-desk congestion and missed appointments while protecting patient privacy in public waiting rooms. |
| **P0** | **Diagnostic Sample State Machine, Dual-Control Verification, Optimistic Concurrency Control & PDF Vault** | Protects clinical safety (patients never see unapproved results), prevents silent concurrent overwrites (`409 Conflict`), and delivers permanent cross-branch digital reports. |
| **P1** | **Row-Locked Transactional Billing Ledger & Live Multi-Branch Analytics** | Eliminates manual financial reconciliation, guarantees atomic partial payments/refunds, and gives leadership real-time operational visibility without spreadsheets. |
| **P0 (Cross-Cutting)** | **Zero-Trust RBAC, Resource Ownership Isolation, Immutable Audit Trail & Transactional Outbox** | Addresses privacy compliance, accountability ("who changed what and why"), and graceful failure recovery. |

---

## 3. Proposed Solution & Reasoning

**CareGrid** is a modular full-stack platform consisting of:
- **Next.js 15 App Router Frontend (`apps/web`)**: Six focused, role-tailored clinical workspaces (**Patient Portal**, **Reception & Queue Desk**, **Doctor Console**, **Diagnostics & Pathology Workbench**, **Billing Ledger**, **Executive Analytics/Audit/Outbox Hub**) plus a public dark-mode **Waiting-Room TV Kiosk** (`/kiosk/[branchCode]`). The UI adheres to US/UK/European clinical design standards (high-contrast typography, tabular numeric alignment for tokens/lab ranges/currency, 1px hairline structure, zero decorative clutter).
- **NestJS 10 Modular API + Socket.IO Gateway (`apps/api`)**: Enforces all business invariants, state transitions, locks, validation, PDF generation, and access controls strictly on the server.
- **PostgreSQL 16/17 + Prisma 6**: Chosen as the system of record for strict ACID transactions, row/advisory locks, partial unique indexes, and reliable aggregations.

---

## 4. Important Technical & Architectural Decisions (Benefits, Limitations & Trade-Offs)

### A. Defense-in-Depth Double-Booking Prevention (Advisory Lock + Partial Unique Index + Idempotency)
- **Decision**: Booking acquires `pg_advisory_xact_lock(hashtext(doctorId:branchId:slotStart))` inside a PostgreSQL transaction AND relies on a database partial unique index:
  ```sql
  CREATE UNIQUE INDEX uniq_active_doctor_slot
  ON appointments (doctor_id, branch_id, slot_start)
  WHERE status IN ('BOOKED', 'CHECKED_IN', 'IN_CONSULTATION');
  ```
  Paired with an `Idempotency-Key` interceptor on `POST` mutations.
- **Benefits**: Mathematically eliminates race conditions across horizontally scaled API nodes while allowing cancelled or disrupted slots to be cleanly rebooked. Verified by an automated 10-parallel-request concurrency test.
- **Trade-off**: Slightly higher lock contention on the exact same slot key (microseconds), which is negligible and desirable for correctness.

### B. Optimistic Concurrency Control (`version` + HTTP 409) Instead of Pessimistic Record Locks for Editing
- **Decision**: Mutable records (`DiagnosticOrder`, `Patient`, `Appointment`, `Invoice`) carry an integer `version` column. Updates execute `UPDATE ... WHERE id = $1 AND version = $2`. On zero rows updated, the API returns HTTP `409 OPTIMISTIC_LOCK_CONFLICT` along with the latest saved state and last editor's identity, opening an interactive side-by-side Conflict Resolution Modal in the UI.
- **Benefits**: Prevents silent overwrites without holding long-lived database locks while a lab technician types test results (which would block other readers/writers or orphan locks if a browser tab crashes).
- **Limitation**: In high-contention edits, the second user must review and reapply changes after reloading the latest version.

### C. Transactional Outbox Pattern for Notifications (`FOR UPDATE SKIP LOCKED`)
- **Decision**: Instead of calling external SMS/Email APIs synchronously inside booking, disruption, or report-approval requests, CareGrid writes `NotificationOutbox` records inside the **same ACID transaction**. A background NestJS worker polls pending messages with `SELECT ... FOR UPDATE SKIP LOCKED`, applies exponential backoff on transient failures, moves exhausted messages to dead-letter `FAILED`, and gives admins a 1-click Retry UI.
- **Benefits**: An SMS provider outage never breaks or rolls back a clinical booking or lab publication; horizontal API replicas cannot double-send messages.
- **Limitation**: Introduces ~1–3 seconds of asynchronous delivery latency (acceptable for SMS/Email; in-app critical queue/disruption alerts also broadcast immediately via Socket.IO after commit).

### D. Append-Only Financial Ledger with Row-Level Locking (`SELECT ... FOR UPDATE`)
- **Decision**: Payments and refunds never mutate historical receipts. Each posting locks the parent `Invoice` row (`FOR UPDATE`), verifies invariants (`payment <= balanceDue`, `refund <= paidAmount - refundedAmount`), appends an immutable `PaymentTransaction` (guarded by unique `idempotency_key`), updates cached invoice totals, and records an `AuditLog` in a single transaction.
- **Benefits**: Prevents negative balances, double-charges on flaky clinic Wi-Fi, and orphaned receipts; makes financial auditing straightforward.
- **Trade-off**: Row-level locks serialize concurrent payments on the *same* invoice (negligible since a single invoice rarely receives simultaneous counter payments).

### E. Dual-Control Separation of Duties & Zero-Trust Patient Isolation
- **Decision**: Short-lived JWT Access Tokens (15 min) + SHA-256 hashed rotating `HttpOnly` Refresh Cookies with **token-family reuse detection** (replaying a rotated token revokes the entire session family). Resource ownership is checked server-side on every patient route, Lab Techs are blocked (`403`) from approving/publishing reports, Patients receive `403` on unapproved reports/PDFs, and Public Kiosks strip all patient PHI.
- **Trade-off**: Storing access tokens strictly in memory on the frontend requires one lightweight silent refresh on full page reload, which improves XSS resilience over `localStorage`. On Vercel production, Next.js same-origin rewrites (`/api/v1/*` → `BACKEND_URL`) keep refresh cookies first-party so Safari/Chrome third-party cookie restrictions never break sessions.

### F. Versioned REST API + OpenAPI (+ Socket.IO) Over GraphQL
- **Decision**: Expose a versioned REST API (`/api/v1/*`) documented with OpenAPI 3.0 / Swagger (`/api/docs`) alongside Socket.IO for live push updates.
- **Benefits**: Native HTTP semantics for concurrency (`409 Conflict`), idempotency headers (`Idempotency-Key`, `X-Idempotent-Replayed`), tracing (`X-Correlation-Id`), direct binary streaming of verified clinical PDFs (`application/pdf`), and predictable per-endpoint RBAC and rate-limiting without GraphQL query-depth DoS or resolver N+1 risk.
- **Trade-off**: Composite pages (e.g., Patient Portal) issue parallel REST fetches via `Promise.all` rather than a single custom projection query; a GraphQL BFF can cleanly wrap these NestJS services later if mobile apps require dynamic field selection.

---

## 4.1 Failure Modes & Edge-Case Recovery Playbook

| Real-World Failure / Edge Case | How CareGrid Handles & Recovers |
| :--- | :--- |
| **10 patients click the same slot at once** | `pg_advisory_xact_lock` + PostgreSQL partial unique index `uniq_active_doctor_slot` → strictly 1 `201 Created`, 9 `409 SLOT_ALREADY_BOOKED`. |
| **Double-click or Wi-Fi drop retries POST** | `Idempotency-Key` interceptor replays the cached response (`X-Idempotent-Replayed: true`) with zero duplicate bookings or charges; mismatched payloads fail with `409`. |
| **Two lab techs edit the same test simultaneously** | Conditional `UPDATE ... WHERE version = expectedVersion` returns `409 OPTIMISTIC_LOCK_CONFLICT` + latest server state & editor metadata; UI opens side-by-side Conflict Resolution Modal. |
| **Operation crashes halfway through a multi-step flow** | Booking+Invoice+Outbox+Audit, Disruption Cascades, and Billing Ledger writes run inside `prisma.$transaction()` — PostgreSQL rolls back cleanly leaving zero partial rows. |
| **External SMS/Email gateway returns HTTP 503** | Transactional Outbox decouples delivery from clinical writes, retries with exponential backoff (`6s`, `18s`, `54s`), isolates exhausted items as `FAILED`, and allows Admin 1-click Retry. |
| **Stolen refresh cookie replayed after rotation** | SHA-256 hashed refresh rotation detects replay (`revokedAt !== null`), immediately revokes the entire `familyId`, logs `AUTH_REFRESH_REUSE_REVOKED_FAMILY`, and forces re-authentication. |
| **Patient steps away from waiting room & misses call** | Marked `SKIPPED`; upon return, **Fair Grace Re-Entry** inserts them behind the next 1 waiting patient (`priorityOrder` interpolation) instead of losing their appointment. |

---

## 5. Business Assumptions & Trade-Offs

1. **Currency & Regional Context**: Priced in BDT with three representative branches (`Dhaka Central`, `Chattogram Bay`, `Sylhet Green`), while keeping currency/timezone cleanly configurable.
2. **Global Patient Uniqueness Key**: Mobile phone number (normalized) and optional National ID act as global deduplication keys across branches; in production, OTP verification or national health ID integration would harden identity merging.
3. **Grace Re-Entry Queue Policy**: When a checked-in patient temporarily leaves and is marked `SKIPPED`, returning places them behind the next 1 waiting patient (`priorityOrder` interpolation)—balancing fairness for waiting patients against compassion for returning patients.
4. **Discount & Refund Authority**: Front-desk receptionists are capped at 15% discounts and cannot issue refunds directly; higher discounts and refunds require `SUPER_ADMIN` approval with a mandatory reason.
5. **Simulated External Gateways**: SMS/Email gateways are simulated via the live Notification Outbox & Failure Simulator so evaluators can verify delivery, backoff, dead-letter handling, and retry without paid third-party credentials.

---

## 6. How CareGrid Addresses the Selected Business Challenges

| Scenario Challenge | CareGrid Implementation | Verification Proof |
| :--- | :--- | :--- |
| Double-booked slots | `pg_advisory_xact_lock` + PostgreSQL partial unique index + `Idempotency-Key` | E2E test: 10 simultaneous requests → 1 `201`, 9 `409` |
| Blind queue & missed turns | Live Socket.IO queues, rolling ETA, grace re-entry, PHI-free `/kiosk/[branchCode]` | E2E test + multi-tab live WS updates |
| Doctor emergency schedule changes | One-click Schedule Override Cascade flagging bookings + computing next slots + outbox alerts | E2E test verifying atomic cascade & 1-click recovery |
| Lab sample tracking & Pathologist review | 7-state server-enforced state machine + accession IDs + PDFKit verified reports | E2E test proving `403` on Lab Tech approve & unapproved PDF |
| Simultaneous edits & accountability | `version` OCC returning `409` + Conflict Resolution Modal + immutable `AuditLog` diff inspector | E2E test proving Tech 2 gets `409` without overwriting Tech 1 |
| Financial complexity (partial pay, discounts, refunds) | Row-locked ACID `Invoice` + append-only `PaymentTransaction` ledger | E2E test verifying overpayment, discount cap, and over-refund rejections |
| Cross-branch duplicate registration | Global `MRN` registry with cross-branch phone lookup & duplicate conflict guidance | E2E test rejecting cross-branch duplicate with existing MRN |
| Management visibility | Live SQL-aggregated Multi-Branch Analytics dashboard (no manual spreadsheets) | E2E test + interactive Branch Scorecard & Recharts dashboard |

---

## 7. Known Limitations & Potential Future Improvements

1. **Multi-Instance WebSocket Scaling**: The current Socket.IO gateway runs in-process on a single NestJS instance. For multi-region/horizontal scaling, attach the `@socket.io/redis-adapter` backed by Redis Pub/Sub.
2. **External Storage & Digital Signatures for PDFs**: PDFs are generated dynamically on demand from verified database records with an integrity hash; at high volume, approved PDFs should be rendered once, signed with an X.509 clinical certificate, and archived in encrypted object storage (S3/GCS) with short-lived pre-signed URLs.
3. **Dedicated Outbox / Queue Infrastructure**: Polling PostgreSQL with `FOR UPDATE SKIP LOCKED` scales comfortably to thousands of notifications per minute; at enterprise scale, bridge the outbox table to BullMQ/Redis or Kafka + real SMS/Email providers (Twilio/SendGrid).
4. **HL7 / FHIR & Lab Analyzer Integration**: Adding bidirectional HL7 v2 / ASTM analyzer interfaces would automate analyte ingestion directly from hematology/biochemistry machines, further reducing manual transcription errors.
5. **Field-Level PHI Encryption & Compliance**: Add KMS-backed envelope encryption for National IDs and clinical notes at rest, automated audit log archival to WORM storage, and MFA (TOTP) for clinician/admin accounts.
