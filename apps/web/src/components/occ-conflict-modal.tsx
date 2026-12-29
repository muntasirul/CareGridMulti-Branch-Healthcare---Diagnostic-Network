'use client';

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button, Modal, StatusBadge } from './ui/primitives';

export interface OccConflictState {
  message: string;
  expectedVersion: number;
  currentVersion: number;
  lastModifiedBy?: { fullName: string; role?: string } | null;
  localDraftSummary: Array<{ label: string; value: string }>;
  serverLatestSummary: Array<{ label: string; value: string }>;
  latestRecord: any;
}

export function OccConflictModal({
  conflict,
  onReloadLatest,
  onClose,
}: {
  conflict: OccConflictState | null;
  onReloadLatest: (latestRecord: any) => void;
  onClose: () => void;
}) {
  if (!conflict) return null;

  return (
    <Modal
      open={Boolean(conflict)}
      onClose={onClose}
      title="Concurrent Edit Prevented (HTTP 409 Conflict)"
      subtitle="Optimistic Concurrency Control protected this clinical record from an accidental simultaneous overwrite."
      maxWidth="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-[#8A5A00]" />
          <div>
            <p className="font-medium">{conflict.message}</p>
            <p className="text-xs text-[#8A5A00] mt-1 font-mono">
              Your draft: v{conflict.expectedVersion} → Current server version: v
              {conflict.currentVersion}
              {conflict.lastModifiedBy?.fullName
                ? ` • Updated by ${conflict.lastModifiedBy.fullName}`
                : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-line bg-canvas p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted block mb-2.5">
              Your Unsaved Draft (v{conflict.expectedVersion})
            </span>
            <dl className="space-y-2 text-xs">
              {conflict.localDraftSummary.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 border-b border-line pb-1.5"
                >
                  <dt className="text-ink-muted">{row.label}</dt>
                  <dd className="font-mono font-medium text-ink">{row.value || '—'}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rounded-xl border border-clinical-200 bg-clinical-50/50 p-4">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-clinical-800">
                Latest Server State (v{conflict.currentVersion})
              </span>
              {conflict.latestRecord?.status && (
                <StatusBadge status={conflict.latestRecord.status} />
              )}
            </div>
            <dl className="space-y-2 text-xs">
              {conflict.serverLatestSummary.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 border-b border-clinical-200/70 pb-1.5"
                >
                  <dt className="text-ink-secondary">{row.label}</dt>
                  <dd className="font-mono font-semibold text-clinical-800">
                    {row.value || '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onReloadLatest(conflict.latestRecord)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Reload Server Version (v{conflict.currentVersion})
          </Button>
        </div>
      </div>
    </Modal>
  );
}
