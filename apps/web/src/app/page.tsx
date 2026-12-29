import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Building2,
  Clock,
  FileCheck2,
  Lock,
  MonitorPlay,
  ShieldCheck,
} from 'lucide-react';

const BRANCHES = [
  { code: 'DHK-01', name: 'Dhaka Central Diagnostic', city: 'Dhanmondi, Dhaka', rooms: 'Rooms 112–305' },
  { code: 'CTG-01', name: 'Chattogram Bay Care', city: 'GEC Circle, Chattogram', rooms: 'Rooms 102–110' },
  { code: 'SYL-01', name: 'Sylhet Green Medical', city: 'Zindabazar, Sylhet', rooms: 'Rooms 101–105' },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Institutional Header */}
      <header className="bg-surface border-b border-line">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded bg-clinical-600 text-white flex items-center justify-center">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <span className="text-base font-semibold tracking-tight text-ink">CareGrid</span>
              <span className="hidden sm:inline-block ml-2 text-xs text-ink-muted border-l border-line pl-2">
                Multi-Branch Healthcare & Diagnostic Network
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/kiosk/DHK-01"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink px-3 py-2 rounded-md border border-line bg-white"
            >
              <MonitorPlay className="h-3.5 w-3.5 text-clinical-600" />
              Waiting-Room Display
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-clinical-600 hover:bg-clinical-700 px-4 py-2 rounded-md transition-colors"
            >
              Portal Sign In
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-12">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-md border border-clinical-200 bg-clinical-50 px-3 py-1 text-xs font-medium text-clinical-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Unified Global MRN • Real-Time Queue • Verified Clinical Diagnostics
            </div>

            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink leading-[1.15]">
              Reliable clinical operations across every branch, consultation room, and laboratory.
            </h1>

            <p className="text-base text-ink-secondary leading-relaxed max-w-2xl">
              CareGrid connects patients, front-desk receptionists, physicians, medical technologists,
              pathologists, and branch leadership in one audited platform—eliminating double-bookings,
              blind waiting-room queues, undelivered lab reports, and billing discrepancies.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-md bg-clinical-600 hover:bg-clinical-700 text-white px-5 py-2.5 text-sm font-medium transition-colors"
              >
                Access Clinical & Patient Portals
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/kiosk/DHK-01"
                className="inline-flex items-center gap-2 rounded-md bg-white hover:bg-slate-50 text-ink border border-line-strong px-4 py-2.5 text-sm font-medium transition-colors"
              >
                <MonitorPlay className="h-4 w-4 text-clinical-600" />
                Open Public Queue Board (DHK-01)
              </Link>
              <a
                href="http://localhost:4000/api/docs"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-md text-clinical-700 hover:bg-clinical-50 px-3.5 py-2.5 text-sm font-medium"
              >
                OpenAPI / Swagger
              </a>
            </div>
          </div>

          {/* Right Operational Summary Box */}
          <div className="lg:col-span-5 bg-surface border border-line rounded-lg shadow-panel divide-y divide-line">
            <div className="px-5 py-3.5 bg-slate-50/70 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Active CareGrid Network
              </span>
              <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                3 Branches Online
              </span>
            </div>
            {BRANCHES.map((b) => (
              <div key={b.code} className="px-5 py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-clinical-700 bg-clinical-50 border border-clinical-200 px-1.5 py-0.5 rounded">
                      {b.code}
                    </span>
                    <span className="text-sm font-medium text-ink">{b.name}</span>
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {b.city} • {b.rooms}
                  </p>
                </div>
                <Link
                  href={`/kiosk/${b.code}`}
                  className="text-xs font-medium text-clinical-700 hover:underline whitespace-nowrap"
                >
                  Live Board →
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Core Operational Guarantees — Clean Swiss Grid */}
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-surface border border-line rounded-lg p-5 space-y-2">
            <Clock className="h-4 w-4 text-clinical-600" />
            <h2 className="text-sm font-semibold text-ink">Zero Double-Bookings</h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              PostgreSQL partial unique indexes and transaction-scoped advisory locks guarantee one
              patient per slot, with automated emergency disruption cascades.
            </p>
          </div>
          <div className="bg-surface border border-line rounded-lg p-5 space-y-2">
            <MonitorPlay className="h-4 w-4 text-clinical-600" />
            <h2 className="text-sm font-semibold text-ink">Live Queue & Dynamic ETA</h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              WebSocket-driven serial tokens, rolling consultation-time ETAs, missed-turn grace
              re-entry, and privacy-safe waiting-room displays with zero PHI exposure.
            </p>
          </div>
          <div className="bg-surface border border-line rounded-lg p-5 space-y-2">
            <FileCheck2 className="h-4 w-4 text-clinical-600" />
            <h2 className="text-sm font-semibold text-ink">Verified Lab Workflow</h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              Guarded sample state machine, dual-control Pathologist approval, Optimistic Locking
              conflict resolution, and cross-branch official PDF downloads.
            </p>
          </div>
          <div className="bg-surface border border-line rounded-lg p-5 space-y-2">
            <Lock className="h-4 w-4 text-clinical-600" />
            <h2 className="text-sm font-semibold text-ink">Audited Ledger & Privacy</h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              Row-locked ACID partial payments and refunds, strict patient ownership checks,
              refresh-token reuse detection, and an immutable before/after audit trail.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            <Building2 className="h-3.5 w-3.5" />
            <span>CareGrid Healthcare & Diagnostic Operations Platform</span>
          </div>
          <span>All patient, clinical, and financial datasets in this environment are fictional.</span>
        </div>
      </footer>
    </div>
  );
}
