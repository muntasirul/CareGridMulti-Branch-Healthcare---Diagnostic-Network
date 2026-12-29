import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  Clock,
  FileCheck2,
  MapPin,
  MonitorPlay,
  Phone,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { CareGridLogo } from '@/components/brand-mark';
import { HomeClinicalSearch } from '@/components/home-clinical-search';
import { API_DOCS_URL } from '@/lib/api';

const CAMPUSES = [
  {
    code: 'DHK-01',
    name: 'CareGrid Dhaka Central',
    region: 'Dhaka Flagship Campus',
    address: 'House 42, Road 27, Dhanmondi, Dhaka 1209',
    phone: '+880-2-55012340',
    highlights: 'Cardiology, Internal Medicine, Endocrinology, Pulmonology & Central Pathology Lab',
  },
  {
    code: 'CTG-01',
    name: 'CareGrid Chattogram Bay',
    region: 'Coastal Specialty Center',
    address: '118 CDA Avenue, GEC Circle, Chattogram 4000',
    phone: '+880-31-2854120',
    highlights: 'Orthopedics, Visiting Cardiology Clinics, Diagnostic Collection & Express Reporting',
  },
  {
    code: 'SYL-01',
    name: 'CareGrid Sylhet Green',
    region: 'Northeast Medical Center',
    address: '24 Zindabazar Medical Lane, Sylhet 3100',
    phone: '+880-821-720945',
    highlights: 'Pediatrics, Endocrinology, Family Care & Cross-Branch Shared Medical Vault',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-surface text-ink flex flex-col">
      {/* Mayo Clinic-Inspired Top Utility & Navigation Header */}
      <header className="bg-surface border-b border-line sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[76px] flex items-center justify-between gap-4">
          <Link href="/">
            <CareGridLogo subtitle="Healthcare & Diagnostics" />
          </Link>

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-ink-secondary">
            <a href="#find-care" className="hover:text-clinical-600 transition-colors">
              Care &amp; Specialties
            </a>
            <a href="#standards" className="hover:text-clinical-600 transition-colors">
              Clinical Standards
            </a>
            <a href="#campuses" className="hover:text-clinical-600 transition-colors">
              Locations
            </a>
            <Link href="/kiosk/DHK-01" className="hover:text-clinical-600 transition-colors">
              Live Queue Boards
            </Link>
            <a
              href={API_DOCS_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-clinical-600 transition-colors"
            >
              OpenAPI Docs
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-clinical-800 hover:text-clinical-600 px-3 py-2"
            >
              <UserCircle2 className="h-4 w-4 text-clinical-600" />
              <span>Log in</span>
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-full bg-clinical-600 hover:bg-clinical-700 text-white text-xs sm:text-sm font-semibold px-5 py-2.5 transition-colors shadow-sm"
            >
              Request appointment
            </Link>
          </div>
        </div>
      </header>

      {/* Atmospheric Full-Bleed Mayo Institutional Hero */}
      <section className="relative bg-clinical-800 text-white overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-45"
          style={{ backgroundImage: "url('/images/hero-campus.jpg')" }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#012D61]/95 via-[#012D61]/85 to-[#012D61]/55"
          aria-hidden="true"
        />

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-20 sm:py-24 lg:py-28">
          <div className="max-w-2xl space-y-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8CC5FF]">
              Multi-Branch Healthcare &amp; Diagnostic Network
            </p>

            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[54px] font-medium tracking-tight leading-[1.12] text-white">
              Transforming your care with certainty at every visit.
            </h1>

            <p className="text-base sm:text-lg text-blue-100/95 leading-relaxed font-normal max-w-xl">
              One unified medical record across every branch, real-time consultation queue tracking,
              and pathologist-verified diagnostic reports—engineered so patients and clinicians never
              wait in the dark.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-white text-clinical-800 hover:bg-blue-50 font-semibold text-sm px-7 py-3.5 transition-colors shadow-sm"
              >
                <Calendar className="h-4 w-4 text-clinical-600" />
                Request an appointment
              </Link>
              <Link
                href="/kiosk/DHK-01"
                className="inline-flex items-center gap-2 rounded-full border border-white/45 bg-white/10 hover:bg-white/20 text-white font-medium text-sm px-6 py-3.5 transition-colors"
              >
                <MonitorPlay className="h-4 w-4" />
                Live waiting-room board
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Prominent Search-First Clinical Directory & Live Availability */}
      <HomeClinicalSearch />

      {/* Editorial Two-Column Feature Band: Patient-Centered Reliability */}
      <section id="standards" className="bg-canvas py-16 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-line shadow-card bg-white">
              <img
                src="/images/clinical-atrium.jpg"
                alt="Bright sunlit atrium inside CareGrid Diagnostic Center"
                className="w-full h-[340px] sm:h-[400px] object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-6 space-y-6">
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-clinical-800 tracking-tight leading-tight">
              Healing starts with clarity, accountability, and zero guesswork.
            </h2>

            <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
              Built for high-volume multi-branch diagnostic centers, CareGrid replaces fragmented
              phone trees and spreadsheets with strict server-side clinical and financial safeguards.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-clinical-800 font-semibold text-sm">
                  <Clock className="h-4 w-4 text-clinical-600" />
                  Zero Double-Bookings
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Database partial unique indexes and advisory locks guarantee one patient per slot,
                  with automated 1-click emergency reschedule cascades.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-clinical-800 font-semibold text-sm">
                  <MonitorPlay className="h-4 w-4 text-clinical-600" />
                  Live Queue &amp; Rolling ETA
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Real-time token progress in your portal, fair grace re-entry if you step away, and
                  privacy-safe waiting-room TV displays.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-clinical-800 font-semibold text-sm">
                  <FileCheck2 className="h-4 w-4 text-clinical-600" />
                  Verified Clinical Reports
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Dual-control Pathologist sign-off, HTTP 409 concurrent-edit protection, and
                  permanent cross-branch official PDF access.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-clinical-800 font-semibold text-sm">
                  <ShieldCheck className="h-4 w-4 text-clinical-600" />
                  Audited Billing &amp; Privacy
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Row-locked partial payments and refunds, patient-isolated PHI permissions, and an
                  immutable before/after audit log.
                </p>
              </div>
            </div>

            <div className="pt-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full border-2 border-clinical-600 text-clinical-600 hover:bg-clinical-600 hover:text-white font-semibold text-sm px-6 py-2.5 transition-colors"
              >
                Explore all 6 clinical &amp; patient roles
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Mayo Clinic Locations Grid (3 Unified Campuses) */}
      <section id="campuses" className="bg-surface border-t border-line py-16 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-serif text-3xl font-semibold text-clinical-800 tracking-tight">
                Locations across our unified network
              </h2>
              <p className="text-sm text-ink-muted mt-1.5 max-w-2xl">
                Register once at any campus—your global Patient MRN, medical history, and verified
                diagnostic PDFs travel with you automatically.
              </p>
            </div>
            <Link
              href="/login"
              className="text-sm font-semibold text-clinical-600 hover:underline inline-flex items-center gap-1"
            >
              Sign in to Patient Portal
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {CAMPUSES.map((c) => (
              <div
                key={c.code}
                className="rounded-2xl border border-line bg-surface p-6 shadow-panel hover:shadow-card transition-shadow flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-clinical-600">
                      {c.region}
                    </span>
                    <span className="font-mono text-xs font-semibold text-clinical-800 bg-clinical-50 border border-clinical-200 px-2.5 py-0.5 rounded-full">
                      {c.code}
                    </span>
                  </div>
                  <h3 className="font-serif text-xl font-semibold text-clinical-800">{c.name}</h3>
                  <p className="text-xs text-ink-secondary leading-relaxed">{c.highlights}</p>
                  <div className="pt-2 space-y-1.5 text-xs text-ink-muted">
                    <p className="flex items-start gap-2">
                      <MapPin className="h-3.5 w-3.5 text-clinical-600 mt-0.5 shrink-0" />
                      <span>{c.address}</span>
                    </p>
                    <p className="flex items-center gap-2 font-mono">
                      <Phone className="h-3.5 w-3.5 text-clinical-600 shrink-0" />
                      <span>{c.phone}</span>
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-line flex items-center justify-between gap-3">
                  <Link
                    href="/login"
                    className="text-xs font-semibold text-clinical-600 hover:underline inline-flex items-center gap-1"
                  >
                    Book visit
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href={`/kiosk/${c.code}`}
                    className="text-xs font-medium text-clinical-800 hover:text-clinical-600 inline-flex items-center gap-1"
                  >
                    <MonitorPlay className="h-3.5 w-3.5" />
                    Live queue TV
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Deep Mayo Institutional Navy Footer */}
      <footer className="bg-clinical-800 text-blue-100 mt-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 border-b border-white/15">
          <div className="space-y-3">
            <CareGridLogo inverted subtitle="Healthcare & Diagnostics" />
            <p className="text-xs text-blue-200/85 leading-relaxed pt-1">
              Reliable, secure, multi-branch clinical operations platform built for patient safety,
              live queue clarity, and diagnostic accountability.
            </p>
          </div>

          <div className="space-y-2.5 text-xs">
            <p className="font-semibold uppercase tracking-wider text-white">For Patients</p>
            <ul className="space-y-2 text-blue-200/90">
              <li>
                <Link href="/login" className="hover:text-white hover:underline">
                  Request an Appointment
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white hover:underline">
                  Track Live Queue Position
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white hover:underline">
                  Download Verified Lab PDFs
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-xs">
            <p className="font-semibold uppercase tracking-wider text-white">Clinical Teams</p>
            <ul className="space-y-2 text-blue-200/90">
              <li>
                <Link href="/login" className="hover:text-white hover:underline">
                  Reception &amp; Global MRN Desk
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white hover:underline">
                  Physician Console &amp; Overrides
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white hover:underline">
                  Pathology &amp; Lab Workbench
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-xs">
            <p className="font-semibold uppercase tracking-wider text-white">
              Displays &amp; Engineering
            </p>
            <ul className="space-y-2 text-blue-200/90">
              <li>
                <Link href="/kiosk/DHK-01" className="hover:text-white hover:underline">
                  Dhaka Central Waiting TV (DHK-01)
                </Link>
              </li>
              <li>
                <Link href="/kiosk/CTG-01" className="hover:text-white hover:underline">
                  Chattogram Bay Waiting TV (CTG-01)
                </Link>
              </li>
              <li>
                <a
                  href={API_DOCS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-white hover:underline"
                >
                  OpenAPI 3.0 / Swagger Reference
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-blue-200/80">
          <span>© 2026 CareGrid Clinical &amp; Diagnostic Network</span>
          <span>All patient records, lab reports, and financial transactions shown are fictional.</span>
        </div>
      </footer>
    </div>
  );
}
