'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { CareGridLogo } from '@/components/brand-mark';

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[CareGrid UI Error Boundary]', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="bg-surface border-b border-line h-[76px] px-4 sm:px-8 flex items-center justify-between">
        <Link href="/">
          <CareGridLogo subtitle="Healthcare & Diagnostics" />
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-surface border border-line rounded-2xl shadow-panel p-8 sm:p-10 text-center space-y-4">
          <div className="mx-auto h-12 w-12 rounded-full bg-red-50 border border-red-200 flex items-center justify-center">
            <AlertTriangle className="h-6 w-6 text-[#B42318]" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-clinical-800">
            Something went wrong
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            An unexpected display error occurred. Your clinical records remain safely stored on the
            server.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex items-center gap-1.5 rounded-full bg-clinical-600 hover:bg-clinical-700 text-white text-sm font-semibold px-6 py-2.5 transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
              Try Again
            </button>
            <Link
              href="/"
              className="inline-flex items-center rounded-full border border-line-strong bg-white hover:bg-clinical-50 text-clinical-800 text-sm font-medium px-5 py-2.5 transition-colors"
            >
              Return Home
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
