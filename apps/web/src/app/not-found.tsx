import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';
import { CareGridLogo } from '@/components/brand-mark';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="bg-surface border-b border-line h-[76px] px-4 sm:px-8 flex items-center justify-between">
        <Link href="/">
          <CareGridLogo subtitle="Healthcare & Diagnostics" />
        </Link>
        <Link
          href="/login"
          className="inline-flex items-center rounded-full bg-clinical-600 hover:bg-clinical-700 text-white text-xs font-semibold px-4 py-2 transition-colors"
        >
          Portal Log In
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-surface border border-line rounded-2xl shadow-panel p-8 sm:p-10 text-center space-y-4">
          <div className="mx-auto h-12 w-12 rounded-full bg-clinical-50 border border-clinical-200 flex items-center justify-center">
            <Compass className="h-6 w-6 text-clinical-600" />
          </div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-clinical-600">
            Error 404
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-clinical-800">
            Page not found
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            The clinical page or resource you requested does not exist or is restricted. Return to
            the CareGrid home page or sign in to your care portal.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-clinical-600 hover:bg-clinical-700 text-white text-sm font-semibold px-6 py-2.5 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Home
            </Link>
            <Link
              href="/kiosk/DHK-01"
              className="inline-flex items-center rounded-full border border-line-strong bg-white hover:bg-clinical-50 text-clinical-800 text-sm font-medium px-5 py-2.5 transition-colors"
            >
              Live Queue Boards
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
