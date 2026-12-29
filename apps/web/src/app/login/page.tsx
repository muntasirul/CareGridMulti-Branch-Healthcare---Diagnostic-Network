'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Activity, ArrowLeft, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { useToast } from '@/providers/toast-provider';
import { getDefaultRouteForRole } from '@/lib/format';
import { Button, Panel } from '@/components/ui/primitives';

const DEMO_ACCOUNTS = [
  {
    role: 'Patient',
    name: 'Amina Rahman (MRN-2026-000101)',
    email: 'patient@caregrid.health',
    scope: 'Cross-branch reports, live queue token A-003, booking',
  },
  {
    role: 'Receptionist',
    name: 'Nadia Sultana',
    email: 'reception@caregrid.health',
    scope: 'Dhaka Central • Global patient search, check-in, queue & billing',
  },
  {
    role: 'Doctor',
    name: 'Dr. Mahmudur Rahman (Cardiology)',
    email: 'doctor@caregrid.health',
    scope: 'Live consult queue, order lab tests, emergency disruption cascade',
  },
  {
    role: 'Lab Tech',
    name: 'Kamrul Hasan',
    email: 'labtech@caregrid.health',
    scope: 'Sample accession, structured result entry & OCC conflict handling',
  },
  {
    role: 'Pathologist',
    name: 'Dr. Nusrat Jahan',
    email: 'pathologist@caregrid.health',
    scope: 'Dual-control clinical verification, publish PDF or reject for retest',
  },
  {
    role: 'Super Admin',
    name: 'Dr. Farhana Kabir',
    email: 'admin@caregrid.health',
    scope: 'All branches • Executive analytics, refunds, audit diffs & outbox retry',
  },
];

export default function LoginPage() {
  const { user, login, registerPatient } = useAuth();
  const { pushToast } = useToast();
  const router = useRouter();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('patient@caregrid.health');
  const [password, setPassword] = useState('CareGrid@2026');
  const [submitting, setSubmitting] = useState(false);

  // Patient self-registration fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regDob, setRegDob] = useState('1994-06-15');
  const [regGender, setRegGender] = useState('Female');
  const [regBlood, setRegBlood] = useState('O+');

  useEffect(() => {
    if (user) {
      router.replace(getDefaultRouteForRole(user.role));
    }
  }, [user, router]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const signedIn = await login(email, password);
      pushToast({
        tone: 'success',
        title: `Signed in as ${signedIn.fullName}`,
        description: `Redirecting to your clinical workspace.`,
      });
      router.push(getDefaultRouteForRole(signedIn.role));
    } catch (err: any) {
      pushToast({
        tone: 'error',
        title: 'Authentication failed',
        description: err?.message || 'Please check your credentials.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickSignIn(demoEmail: string) {
    setEmail(demoEmail);
    setPassword('CareGrid@2026');
    setSubmitting(true);
    try {
      const signedIn = await login(demoEmail, 'CareGrid@2026');
      router.push(getDefaultRouteForRole(signedIn.role));
    } catch (err: any) {
      pushToast({
        tone: 'error',
        title: 'Demo login failed',
        description: err?.message || 'Ensure the CareGrid API server is running.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await registerPatient({
        fullName: regName,
        email: regEmail,
        password: regPassword,
        phone: regPhone,
        dateOfBirth: regDob,
        gender: regGender,
        bloodGroup: regBlood,
      });
      pushToast({
        tone: 'success',
        title: 'Global Patient MRN Activated',
        description: `Welcome, ${created.fullName}. Your CareGrid ID works across all branches.`,
      });
      router.push('/patient');
    } catch (err: any) {
      pushToast({
        tone: 'error',
        title: 'Registration failed',
        description: err?.message || 'Please review the fields.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <header className="bg-surface border-b border-line h-14 px-4 sm:px-6 flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
          <div className="h-7 w-7 rounded bg-clinical-600 text-white flex items-center justify-center">
            <Activity className="h-4 w-4" />
          </div>
          CareGrid
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Network Overview
        </Link>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Auth Form */}
        <Panel className="lg:col-span-6 p-6">
          <div className="flex border-b border-line mb-6">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex items-center gap-1.5 pb-3 px-1 mr-6 text-sm font-medium border-b-2 transition-colors ${
                mode === 'login'
                  ? 'border-clinical-600 text-clinical-700'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              <KeyRound className="h-4 w-4" />
              Portal Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`flex items-center gap-1.5 pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${
                mode === 'register'
                  ? 'border-clinical-600 text-clinical-700'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              <UserPlus className="h-4 w-4" />
              New Patient Registration
            </button>
          </div>

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h1 className="text-lg font-semibold text-ink">Sign in to CareGrid</h1>
                <p className="text-xs text-ink-muted mt-0.5">
                  Protected with short-lived JWT tokens and rotating HttpOnly refresh sessions.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-line-strong bg-white px-3 py-2 text-sm text-ink focus:border-clinical-600"
                  placeholder="name@caregrid.health"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-line-strong bg-white px-3 py-2 text-sm text-ink focus:border-clinical-600"
                />
              </div>

              <Button type="submit" disabled={submitting} className="w-full">
                {submitting ? 'Signing in…' : 'Sign In'}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h1 className="text-lg font-semibold text-ink">Create Unified Patient Account</h1>
                <p className="text-xs text-ink-muted mt-0.5">
                  Issues one global MRN recognized across Dhaka, Chattogram, and Sylhet branches.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Full Name
                  </label>
                  <input
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    className="w-full rounded-md border border-line-strong px-3 py-2 text-sm"
                    placeholder="e.g. Samira Kabir"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Mobile Phone
                  </label>
                  <input
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    className="w-full rounded-md border border-line-strong px-3 py-2 text-sm font-mono"
                    placeholder="+88017..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="w-full rounded-md border border-line-strong px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    minLength={8}
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full rounded-md border border-line-strong px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    required
                    value={regDob}
                    onChange={(e) => setRegDob(e.target.value)}
                    className="w-full rounded-md border border-line-strong px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Gender
                  </label>
                  <select
                    value={regGender}
                    onChange={(e) => setRegGender(e.target.value)}
                    className="w-full rounded-md border border-line-strong px-2.5 py-2 text-xs bg-white"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Blood Group
                  </label>
                  <select
                    value={regBlood}
                    onChange={(e) => setRegBlood(e.target.value)}
                    className="w-full rounded-md border border-line-strong px-2.5 py-2 text-xs bg-white"
                  >
                    {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <Button type="submit" disabled={submitting} className="w-full">
                {submitting ? 'Creating Account…' : 'Register & Access Portal'}
              </Button>
            </form>
          )}
        </Panel>

        {/* Right: Evaluator 6-Role Demo Access Matrix */}
        <Panel className="lg:col-span-6 overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/80 border-b border-line flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-clinical-600" />
              <span className="text-xs font-semibold uppercase tracking-wider text-ink">
                Role-Based Evaluation Accounts
              </span>
            </div>
            <span className="text-[11px] font-mono text-ink-muted">
              Password: <strong className="text-ink">CareGrid@2026</strong>
            </span>
          </div>

          <div className="divide-y divide-line">
            {DEMO_ACCOUNTS.map((acc) => (
              <div
                key={acc.email}
                className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-clinical-50 text-clinical-800 border border-clinical-200">
                      {acc.role}
                    </span>
                    <span className="text-xs font-semibold text-ink truncate">{acc.name}</span>
                  </div>
                  <p className="text-[11px] font-mono text-ink-muted mt-0.5">{acc.email}</p>
                  <p className="text-[11px] text-ink-secondary mt-0.5">{acc.scope}</p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={submitting}
                  onClick={() => void handleQuickSignIn(acc.email)}
                  className="shrink-0"
                >
                  Sign In
                </Button>
              </div>
            ))}
          </div>
        </Panel>
      </main>
    </div>
  );
}
