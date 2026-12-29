'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, FlaskConical, MapPin, Search, Stethoscope } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatCurrency, getDefaultRouteForRole, todayYMD } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';

const SPECIALTY_CHIPS = [
  'All Specialties',
  'Cardiology',
  'Internal Medicine',
  'Endocrinology',
  'Orthopedics',
  'Pediatrics',
  'Pulmonology',
];

export function HomeClinicalSearch() {
  const { user } = useAuth();
  const portalHref = user ? getDefaultRouteForRole(user.role) : '/login';
  const [query, setQuery] = useState('');
  const [activeSpecialty, setActiveSpecialty] = useState('All Specialties');
  const [doctors, setDoctors] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<any[]>(`/doctors?date=${todayYMD()}`, { skipAuthRefresh: true }).catch(() => []),
      apiRequest<any[]>('/diagnostics/catalog', { skipAuthRefresh: true }).catch(() => []),
    ]).then(([docs, tests]) => {
      if (!active) return;
      setDoctors(docs);
      setCatalog(tests);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const filteredDoctors = useMemo(() => {
    const q = query.trim().toLowerCase();
    return doctors.filter((d) => {
      const specMatch =
        activeSpecialty === 'All Specialties' ||
        d.specialty.toLowerCase() === activeSpecialty.toLowerCase();
      const qMatch =
        !q ||
        d.fullName.toLowerCase().includes(q) ||
        d.specialty.toLowerCase().includes(q) ||
        d.qualifications.toLowerCase().includes(q);
      return specMatch && qMatch;
    });
  }, [doctors, query, activeSpecialty]);

  const filteredTests = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.slice(0, 6);
    return catalog
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.code.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [catalog, query]);

  return (
    <section id="find-care" className="bg-surface border-b border-line py-14 sm:py-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left 7 cols: Find Specialists & Live Slot Availability */}
        <div className="lg:col-span-7 space-y-5">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-clinical-800 tracking-tight">
              Find specialists, departments & live slots
            </h2>
            <p className="text-sm text-ink-muted mt-1.5">
              Real-time availability synchronized across Dhaka Central, Chattogram Bay, and Sylhet Green.
            </p>
          </div>

          {/* Mayo Clinic-style Prominent Pill Search Bar */}
          <div className="relative">
            <Search className="h-5 w-5 text-clinical-600 absolute left-4 top-3.5" />
            <input
              id="home-clinical-search"
              name="clinicalSearch"
              aria-label="Search doctors, specialties, or diagnostic tests"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search doctors, specialties, or diagnostic tests (e.g. Cardiology, HbA1c)…"
              className="w-full rounded-full border border-line-strong bg-white pl-12 pr-5 py-3 text-sm text-ink placeholder:text-ink-muted shadow-panel focus:border-clinical-600"
            />
          </div>

          {/* Specialty Filter Chips */}
          <div className="flex flex-wrap gap-2">
            {SPECIALTY_CHIPS.map((spec) => {
              const selected = activeSpecialty === spec;
              return (
                <button
                  key={spec}
                  type="button"
                  onClick={() => setActiveSpecialty(spec)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors ${
                    selected
                      ? 'bg-clinical-800 text-white border-clinical-800'
                      : 'bg-canvas text-ink-secondary border-line hover:border-clinical-600 hover:text-clinical-600'
                  }`}
                >
                  {spec}
                </button>
              );
            })}
          </div>

          {/* Live Doctor Results List */}
          <div className="divide-y divide-line border-t border-b border-line">
            {!loaded ? (
              <p className="py-6 text-sm text-ink-muted">Loading live physician schedules…</p>
            ) : filteredDoctors.length === 0 ? (
              <p className="py-6 text-sm text-ink-muted">
                No specialists match &ldquo;{query}&rdquo;. Try clearing your search filter.
              </p>
            ) : (
              filteredDoctors.slice(0, 4).map((doc) => (
                <div
                  key={doc.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Stethoscope className="h-4 w-4 text-clinical-600 shrink-0" />
                      <h3 className="text-base font-semibold text-clinical-800">{doc.fullName}</h3>
                      <span className="text-xs font-medium text-clinical-600 bg-clinical-50 px-2.5 py-0.5 rounded-full">
                        {doc.specialty}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted mt-1">{doc.qualifications}</p>
                    <p className="text-xs text-ink-secondary mt-1 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                      <span>
                        {doc.branches.map((b: any) => b.name.replace('CareGrid ', '')).join(' • ')}
                      </span>
                      <span className="text-line-strong">|</span>
                      <span className="font-mono text-[#1B7F55] font-medium">
                        {doc.availableSlotCount} slots open today
                      </span>
                    </p>
                  </div>

                  <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                      {formatCurrency(doc.consultationFee)}
                    </span>
                    <Link
                      href={portalHref}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-clinical-600 hover:text-clinical-700 hover:underline"
                    >
                      Request slot
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right 5 cols: Diagnostic Test Directory (Mayo Clinic Health Library Column) */}
        <div className="lg:col-span-5 bg-canvas border border-line rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-line pb-3.5">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-clinical-600" />
              <h3 className="font-serif text-lg font-semibold text-clinical-800">
                Diagnostic Test Directory
              </h3>
            </div>
            <span className="text-[11px] font-mono text-ink-muted">Verified PDF</span>
          </div>

          <p className="text-xs text-ink-secondary leading-relaxed">
            Every specimen is barcoded with an accession ID, reviewed by a Consultant Pathologist,
            and released straight to your cross-branch digital vault.
          </p>

          <div className="divide-y divide-line">
            {filteredTests.length === 0 ? (
              <p className="py-4 text-xs text-ink-muted">No matching diagnostic tests.</p>
            ) : (
              filteredTests.map((t) => (
                <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-clinical-800 truncate">{t.name}</p>
                    <p className="text-[11px] text-ink-muted">
                      <span className="font-mono text-clinical-600">{t.code}</span> • {t.sampleType}{' '}
                      • Est. TAT {t.turnaroundHours}h
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-ink tabular-nums shrink-0">
                    {formatCurrency(t.price)}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="pt-2">
            <Link
              href={portalHref}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-clinical-600 hover:text-clinical-700 hover:underline"
            >
              Access verified lab reports in Patient Portal
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
