'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { useToast } from '@/providers/toast-provider';
import { apiRequest } from '@/lib/api';
import { getDefaultRouteForRole } from '@/lib/format';
import { CareGridLogo } from '@/components/brand-mark';
import { Button, Panel } from '@/components/ui/primitives';

const DEMO_ACCOUNTS = [
  {
    role: 'Patient',
    name: 'Amina Rahman (MRN-2026-000101)',
    email: 'patient@caregrid.health',
    scope: 'Cross-branch verified lab PDFs, live queue token A-003, slot booking',
  },
  {
    role: 'Receptionist',
    name: 'Nadia Sultana',
    email: 'reception@caregrid.health',
    scope: 'Dhaka Central • Unified patient lookup, check-in, queue & billing',
  },
  {
    role: 'Doctor',
    name: 'Dr. Mahmudur Rahman (Cardiology)',
    email: 'doctor@caregrid.health',
    scope: 'Chamber queue, cross-branch patient chart, lab orders & disruption cascade',
  },
  {
    role: 'Lab Tech',
    name: 'Kamrul Hasan',
    email: 'labtech@caregrid.health',
    scope: 'Sample accession, structured result entry & 409 OCC conflict testing',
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
    scope: 'All branches • Multi-branch analytics, refunds, audit diffs & outbox retry',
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
  const [formError, setFormError] = useState<string | null>(null);
  const [dbNotConfigured, setDbNotConfigured] = useState(false);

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

  useEffect(() => {
    apiRequest('/health', { skipAuthRefresh: true })
      .then((h) => {
        if (h?.database === 'not_configured') {
          setDbNotConfigured(true);
        }
      })
      .catch(() => {
        // ignore network check error
      });
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const signedIn = await login(email, password);
      pushToast({
        tone: 'success',
        title: `Welcome, ${signedIn.fullName}`,
        description: 'Opening your CareGrid clinical workspace.',
      });
      router.push(getDefaultRouteForRole(signedIn.role));
    } catch (err: any) {
      const msg = err?.message || 'Please verify your email and password.';
      setFormError(msg);
      pushToast({
        tone: 'error',
        title: 'Sign-in unsuccessful',
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickSignIn(demoEmail: string) {
    setFormError(null);
    setEmail(demoEmail);
    setPassword('CareGrid@2026');
    setSubmitting(true);
    try {
      const signedIn = await login(demoEmail, 'CareGrid@2026');
      router.push(getDefaultRouteForRole(signedIn.role));
    } catch (err: any) {
      const msg = err?.message || 'Ensure the CareGrid API and PostgreSQL database are connected.';
      setFormError(msg);
      pushToast({
        tone: 'error',
        title: 'Demo sign-in failed',
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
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
        title: 'Unified Global MRN Activated',
        description: `Welcome, ${created.fullName}. Your ID is active across all branches.`,
      });
      router.push('/patient');
    } catch (err: any) {
      const msg = err?.message || 'Please review your information.';
      setFormError(msg);
      pushToast({
        tone: 'error',
        title: 'Registration error',
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <header className="bg-surface border-b border-line h-[72px] px-4 sm:px-8 flex items-center justify-between">
        <Link href="/">
          <CareGridLogo subtitle="Patient & Clinical Portal" />
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-clinical-600 hover:text-clinical-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to CareGrid Home
        </Link>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Institutional Sign-In / Registration Card */}
        <Panel className="lg:col-span-6 p-7 sm:p-8">
          <div className="flex border-b border-line mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setFormError(null);
              }}
              className={`flex items-center gap-2 pb-3.5 px-1 mr-7 text-sm font-semibold border-b-2 transition-colors ${
                mode === 'login'
                  ? 'border-clinical-600 text-clinical-800'
                  : 'border-transparent text-ink-muted hover:text-clinical-800'
              }`}
            >
              <KeyRound className="h-4 w-4" />
              Portal Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setFormError(null);
              }}
              className={`flex items-center gap-2 pb-3.5 px-1 text-sm font-semibold border-b-2 transition-colors ${
                mode === 'register'
                  ? 'border-clinical-600 text-clinical-800'
                  : 'border-transparent text-ink-muted hover:text-clinical-800'
              }`}
            >
              <UserPlus className="h-4 w-4" />
              Create Patient Account
            </button>
          </div>

          {dbNotConfigured && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-[#8A5A00] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Cloud PostgreSQL Not Linked Yet</p>
                <p className="mt-0.5 leading-relaxed">
                  Connect a PostgreSQL database (<code>DATABASE_URL</code>) to{' '}
                  <strong>caregrid-api</strong> in Vercel Storage and redeploy to activate cloud
                  login and registration.
                </p>
              </div>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-[#B42318] flex items-start gap-2.5"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h1 className="font-serif text-2xl font-semibold text-clinical-800">
                  Log in to CareGrid
                </h1>
                <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                  Secured with short-lived access JWTs, rotating HttpOnly refresh cookies, and
                  token-family replay protection.
                </p>
              </div>

              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                  Email Address
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-line-strong bg-white px-4 py-2.5 text-sm text-ink focus:border-clinical-600"
                  placeholder="name@caregrid.health"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                  Password
                </label>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-line-strong bg-white px-4 py-2.5 text-sm text-ink focus:border-clinical-600"
                />
              </div>

              <div className="pt-1">
                <Button type="submit" disabled={submitting} className="w-full">
                  {submitting ? 'Verifying credentials…' : 'Log In'}
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h1 className="font-serif text-2xl font-semibold text-clinical-800">
                  Create your unified Patient ID
                </h1>
                <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                  One CareGrid MRN connects your appointments and verified reports across Dhaka,
                  Chattogram, and Sylhet.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-full-name" className="block text-xs font-semibold text-ink-secondary mb-1">
                    Full Name
                  </label>
                  <input
                    id="reg-full-name"
                    name="fullName"
                    autoComplete="name"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    className="w-full rounded-xl border border-line-strong px-3.5 py-2 text-sm"
                    placeholder="e.g. Samira Kabir"
                  />
                </div>
                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-semibold text-ink-secondary mb-1">
                    Mobile Phone
                  </label>
                  <input
                    id="reg-phone"
                    name="phone"
                    autoComplete="tel"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    className="w-full rounded-xl border border-line-strong px-3.5 py-2 text-sm font-mono"
                    placeholder="+88017..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-ink-secondary mb-1">
                    Email Address
                  </label>
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="w-full rounded-xl border border-line-strong px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-password" className="cg-label">
                    Password (8+ chars, Aa1@)
                  </label>
                  <input
                    id="reg-password"
                    name="newPassword"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full rounded-xl border border-line-strong px-3.5 py-2 text-sm focus:border-clinical-600 focus:outline-none"
                    placeholder="e.g. CareGrid@2026"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="reg-dob" className="block text-xs font-semibold text-ink-secondary mb-1">
                    Date of Birth
                  </label>
                  <input
                    id="reg-dob"
                    name="dateOfBirth"
                    type="date"
                    autoComplete="bday"
                    required
                    value={regDob}
                    onChange={(e) => setRegDob(e.target.value)}
                    className="w-full rounded-xl border border-line-strong px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="reg-gender" className="block text-xs font-semibold text-ink-secondary mb-1">
                    Gender
                  </label>
                  <select
                    id="reg-gender"
                    name="gender"
                    value={regGender}
                    onChange={(e) => setRegGender(e.target.value)}
                    className="w-full rounded-xl border border-line-strong px-3 py-2 text-xs bg-white"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-blood" className="block text-xs font-semibold text-ink-secondary mb-1">
                    Blood Group
                  </label>
                  <select
                    id="reg-blood"
                    name="bloodGroup"
                    value={regBlood}
                    onChange={(e) => setRegBlood(e.target.value)}
                    className="w-full rounded-xl border border-line-strong px-3 py-2 text-xs bg-white"
                  >
                    {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-1">
                <Button type="submit" disabled={submitting} className="w-full">
                  {submitting ? 'Creating Account…' : 'Create Patient Account'}
                </Button>
              </div>
            </form>
          )}
        </Panel>

        {/* Right: Role-Based Evaluation Access Directory */}
        <Panel className="lg:col-span-6 overflow-hidden">
          <div className="px-6 py-4 bg-clinical-800 text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#8CC5FF]" />
              <span className="font-serif text-base font-medium">
                Role-Based Evaluation Directory
              </span>
            </div>
            <span className="text-xs font-mono text-blue-200">
              Password: <strong className="text-white">CareGrid@2026</strong>
            </span>
          </div>

          <div className="divide-y divide-line">
            {DEMO_ACCOUNTS.map((acc) => (
              <div
                key={acc.email}
                className="px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-clinical-50/40 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-clinical-50 text-clinical-700 border border-clinical-200">
                      {acc.role}
                    </span>
                    <span className="text-xs font-semibold text-clinical-800 truncate">
                      {acc.name}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-ink-muted mt-1">{acc.email}</p>
                  <p className="text-[11.5px] text-ink-secondary mt-0.5">{acc.scope}</p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={submitting}
                  onClick={() => void handleQuickSignIn(acc.email)}
                  className="shrink-0"
                >
                  Log In
                </Button>
              </div>
            ))}
          </div>
        </Panel>
      </main>
    </div>
  );
}
