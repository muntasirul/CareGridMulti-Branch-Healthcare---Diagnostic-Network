# CareGrid — Database Schema & Entity Relationship Diagram (ERD)

PostgreSQL 16/17 relational schema managed with Prisma migrations (`apps/api/prisma/schema.prisma`).

## Entity Relationship Diagram

```mermaid
erDiagram
    Branch ||--o{ User : employs
    Branch ||--o{ Patient : originates_mrn
    Branch ||--o{ DoctorSchedule : hosts
    Branch ||--o{ ScheduleOverride : scopes
    Branch ||--o{ Appointment : schedules
    Branch ||--o{ DoctorDailyQueue : runs
    Branch ||--o{ DiagnosticOrder : processes
    Branch ||--o{ Invoice : bills
    Branch ||--o{ PaymentTransaction : records
    Branch ||--o{ NotificationOutbox : routes
    Branch ||--o{ AuditLog : scopes

    User ||--o{ RefreshToken : authenticates
    User ||--o| DoctorProfile : clinician_profile
    User ||--o| Patient : portal_account
    User ||--o{ AuditLog : acts_as

    Patient ||--o{ Appointment : books
    Patient ||--o{ QueueEntry : waits_in
    Patient ||--o{ DiagnosticOrder : receives
    Patient ||--o{ Invoice : billed_to
    Patient ||--o{ NotificationOutbox : notified_by

    DoctorProfile ||--o{ DoctorSchedule : defines_weekly
    DoctorProfile ||--o{ ScheduleOverride : blocks_or_delays
    DoctorProfile ||--o{ Appointment : consults
    DoctorProfile ||--o{ DoctorDailyQueue : serves

    Appointment ||--o| QueueEntry : checks_into
    DoctorDailyQueue ||--o{ QueueEntry : sequences

    DiagnosticOrder ||--|{ DiagnosticOrderItem : contains
    DiagnosticTestCatalog ||--o{ DiagnosticOrderItem : templates
    DiagnosticOrderItem ||--o{ DiagnosticResultValue : measures

    Invoice ||--|{ InvoiceLineItem : itemizes
    Invoice ||--o{ PaymentTransaction : ledger_entries
```

## Schema Integrity & Concurrency Strategy

| Table | Key Constraints & Indexes | Engineering Purpose |
| :--- | :--- | :--- |
| `patients` | `UNIQUE(mrn)`, `UNIQUE(phone)`, `UNIQUE(national_id)`, `version INT` | Unified global patient identity across all branches; prevents re-registration duplicates; OCC version protection on profile edits. |
| `appointments` | **Partial Unique Index**: `CREATE UNIQUE INDEX uniq_active_doctor_slot ON appointments (doctor_id, branch_id, slot_start) WHERE status IN ('BOOKED', 'CHECKED_IN', 'IN_CONSULTATION')` + `version INT` | Makes double-booking mathematically impossible at the database engine level while allowing cancelled/disrupted slots to be rebooked cleanly. |
| `doctor_daily_queues` | `UNIQUE(doctor_id, branch_id, queue_date)` + `SELECT ... FOR UPDATE` on `last_token_number` | Guarantees collision-free monotonic daily serial tokens (`A-001`, `A-002`, …) and tracks rolling average consultation duration for dynamic ETA. |
| `queue_entries` | `UNIQUE(daily_queue_id, token_number)`, `INDEX(daily_queue_id, status, priority_order)` | Supports fair grace re-entry via `priority_order` interpolation when a skipped patient returns. |
| `diagnostic_orders` | `UNIQUE(order_code)`, `UNIQUE(accession_number)`, `version INT`, `last_modified_by_id` | Enforces Optimistic Concurrency Control (`UPDATE ... WHERE id = $1 AND version = $2`), preventing simultaneous lab staff edits from silently overwriting results. |
| `diagnostic_result_values` | `UNIQUE(order_item_id, analyte_key)` | Structured clinical analytes with automated `LOW` / `NORMAL` / `HIGH` / `CRITICAL` flagging against reference bounds. |
| `invoices` & `payment_transactions` | Row lock `SELECT ... FOR UPDATE` on `invoices`, `UNIQUE(idempotency_key)` on `payment_transactions` | Append-only financial ledger guaranteeing ACID partial payments, overpayment rejection, and safe refunds without lost updates. |
| `notification_outbox` | `INDEX(status, next_attempt_at)` + `FOR UPDATE SKIP LOCKED` worker polling | Transactional Outbox pattern ensures notifications commit atomically with bookings, disruptions, and published reports with automatic retry backoff and dead-letter recovery. |
| `audit_logs` | Append-only table (`before_json`, `after_json`, `reason`, `correlation_id`) | Full accountability for clinical and financial actions; zero update/delete endpoints exposed. |
| `refresh_tokens` | `UNIQUE(token_hash)`, `INDEX(user_id, family_id)` | SHA-256 hashed refresh tokens with rotation and family revocation upon replay detection. |
| `idempotency_keys` | `UNIQUE(key)`, `request_hash`, `response_body`, `expires_at` | Prevents duplicate bookings/charges caused by double-clicks or unstable clinic Wi-Fi retries. |
