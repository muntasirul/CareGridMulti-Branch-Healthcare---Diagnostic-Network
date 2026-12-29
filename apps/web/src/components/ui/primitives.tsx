'use client';

import React from 'react';
import { X } from 'lucide-react';

const STATUS_MAP: Record<string, { label: string; classes: string; dot: string }> = {
  BOOKED: { label: 'Booked', classes: 'bg-clinical-50 text-clinical-700 border-clinical-200', dot: 'bg-clinical-600' },
  CHECKED_IN: { label: 'Checked In', classes: 'bg-indigo-50 text-indigo-800 border-indigo-200', dot: 'bg-indigo-600' },
  IN_CONSULTATION: { label: 'In Consultation', classes: 'bg-clinical-800 text-white border-clinical-800', dot: 'bg-blue-300' },
  COMPLETED: { label: 'Completed', classes: 'bg-emerald-50 text-[#1B7F55] border-emerald-200', dot: 'bg-[#1B7F55]' },
  CANCELLED: { label: 'Cancelled', classes: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400' },
  NO_SHOW: { label: 'No Show', classes: 'bg-slate-100 text-slate-700 border-slate-300', dot: 'bg-slate-500' },
  DISRUPTED: { label: 'Disrupted', classes: 'bg-red-50 text-[#B42318] border-red-200', dot: 'bg-[#B42318]' },

  WAITING: { label: 'Waiting', classes: 'bg-amber-50 text-[#8A5A00] border-amber-200', dot: 'bg-amber-500' },
  CALLED: { label: 'Called', classes: 'bg-clinical-50 text-clinical-800 border-clinical-200', dot: 'bg-clinical-600' },
  SKIPPED: { label: 'Skipped', classes: 'bg-orange-50 text-orange-800 border-orange-200', dot: 'bg-orange-500' },

  ORDERED: { label: 'Ordered', classes: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-500' },
  SAMPLE_COLLECTED: { label: 'Sample Collected', classes: 'bg-clinical-50 text-clinical-700 border-clinical-200', dot: 'bg-clinical-600' },
  IN_TESTING: { label: 'In Testing', classes: 'bg-indigo-50 text-indigo-800 border-indigo-200', dot: 'bg-indigo-600' },
  RESULT_ENTERED: { label: 'Result Entered', classes: 'bg-sky-50 text-sky-800 border-sky-200', dot: 'bg-sky-600' },
  UNDER_REVIEW: { label: 'Under Review', classes: 'bg-amber-50 text-[#8A5A00] border-amber-200', dot: 'bg-amber-600' },
  APPROVED_PUBLISHED: { label: 'Verified & Published', classes: 'bg-emerald-50 text-[#1B7F55] border-emerald-200', dot: 'bg-[#1B7F55]' },
  REJECTED_RETEST: { label: 'Rejected — Retest', classes: 'bg-red-50 text-[#B42318] border-red-200', dot: 'bg-[#B42318]' },

  NORMAL: { label: 'Normal', classes: 'bg-emerald-50 text-[#1B7F55] border-emerald-200', dot: 'bg-[#1B7F55]' },
  LOW: { label: 'Low', classes: 'bg-amber-50 text-[#8A5A00] border-amber-200', dot: 'bg-amber-600' },
  HIGH: { label: 'High', classes: 'bg-red-50 text-[#B42318] border-red-200', dot: 'bg-[#B42318]' },
  CRITICAL: { label: 'Critical', classes: 'bg-red-100 text-red-950 border-red-300 font-semibold', dot: 'bg-red-700' },

  UNPAID: { label: 'Unpaid', classes: 'bg-red-50 text-[#B42318] border-red-200', dot: 'bg-[#B42318]' },
  PARTIALLY_PAID: { label: 'Partially Paid', classes: 'bg-amber-50 text-[#8A5A00] border-amber-200', dot: 'bg-amber-600' },
  PAID: { label: 'Paid', classes: 'bg-emerald-50 text-[#1B7F55] border-emerald-200', dot: 'bg-[#1B7F55]' },
  PARTIALLY_REFUNDED: { label: 'Part. Refunded', classes: 'bg-orange-50 text-orange-800 border-orange-200', dot: 'bg-orange-600' },
  REFUNDED: { label: 'Refunded', classes: 'bg-slate-100 text-slate-700 border-slate-300', dot: 'bg-slate-500' },
  VOID: { label: 'Void', classes: 'bg-slate-100 text-slate-500 border-slate-200', dot: 'bg-slate-400' },

  SENT: { label: 'Delivered', classes: 'bg-emerald-50 text-[#1B7F55] border-emerald-200', dot: 'bg-[#1B7F55]' },
  PENDING: { label: 'Queued', classes: 'bg-amber-50 text-[#8A5A00] border-amber-200', dot: 'bg-amber-600' },
  FAILED: { label: 'Failed (Dead-Letter)', classes: 'bg-red-50 text-[#B42318] border-red-200', dot: 'bg-[#B42318]' },
  URGENT: { label: 'Urgent', classes: 'bg-red-50 text-[#B42318] border-red-200', dot: 'bg-[#B42318]' },
  ROUTINE: { label: 'Routine', classes: 'bg-slate-50 text-slate-700 border-slate-200', dot: 'bg-slate-400' },
};

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_MAP[status] || {
    label: status.replace(/_/g, ' '),
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-500',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-tight whitespace-nowrap ${meta.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function Panel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`bg-surface border border-line rounded-2xl shadow-panel ${className}`}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-6 border-b border-line mb-7">
      <div>
        <h1 className="font-serif text-2xl sm:text-[28px] font-semibold tracking-tight text-clinical-800 leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-ink-muted mt-1.5 max-w-3xl leading-relaxed">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 flex-wrap">{actions}</div>}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  meta,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  meta?: string;
  tone?: 'default' | 'clinical' | 'warning' | 'danger' | 'success';
}) {
  const topBorder =
    tone === 'clinical'
      ? 'border-t-clinical-600'
      : tone === 'warning'
        ? 'border-t-amber-500'
        : tone === 'danger'
          ? 'border-t-[#B42318]'
          : tone === 'success'
            ? 'border-t-[#1B7F55]'
            : 'border-t-clinical-800';

  return (
    <div
      className={`bg-surface border border-line border-t-[3px] ${topBorder} rounded-2xl px-5 py-4 shadow-panel`}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
        {label}
      </p>
      <p className="font-serif text-[28px] font-semibold text-clinical-800 tabular-nums mt-1.5 leading-none">
        {value}
      </p>
      {meta && <p className="text-xs text-ink-muted mt-2 leading-snug">{meta}</p>}
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const variants = {
    primary:
      'bg-clinical-600 text-white hover:bg-clinical-700 border border-clinical-600 disabled:opacity-50 shadow-sm',
    secondary:
      'bg-white text-clinical-800 hover:bg-clinical-50 border border-line-strong disabled:opacity-50',
    danger:
      'bg-[#B42318] text-white hover:bg-red-800 border border-[#B42318] disabled:opacity-50',
    ghost: 'bg-transparent text-clinical-600 hover:bg-clinical-50 border border-transparent',
  };
  const sizes = {
    sm: 'px-3.5 py-1.5 text-xs rounded-full',
    md: 'px-5 py-2.5 text-sm rounded-full',
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#012D61]/45 backdrop-blur-[1px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} bg-surface border border-line rounded-2xl shadow-popover overflow-hidden my-8`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-line bg-canvas/80">
          <div>
            <h2 className="font-serif text-lg font-semibold text-clinical-800">{title}</h2>
            {subtitle && (
              <p className="text-xs text-ink-muted mt-1 leading-relaxed">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-muted hover:text-ink p-1.5 rounded-full hover:bg-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
