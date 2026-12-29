#!/usr/bin/env node
/**
 * Full-Stack SQA Smoke & Security Verification Suite
 * Tests every web route, hidden OpenAPI invariant, security headers, all 6 role logins,
 * privilege-escalation defenses, PDF generation, PHI-free kiosks, CSRF, and UUID SQLi guards.
 */

const WEB_URL = (process.env.SQA_WEB_URL || 'http://localhost:3000').replace(/\/+$/, '');
const API_URL = (process.env.SQA_API_URL || 'http://localhost:4000/api/v1').replace(/\/+$/, '');
const ALLOWED_ORIGIN = process.env.SQA_ORIGIN || WEB_URL;

let passed = 0;
let failed = 0;

function assert(condition, label, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    console.error(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

async function apiReq(method, path, opts = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.origin !== undefined ? { Origin: opts.origin } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, ct, data, headers: res.headers };
}

async function main() {
  console.log(`\n[CareGrid SQA] Web=${WEB_URL} | API=${API_URL}\n`);

  // 1. Frontend Routes, Mayo Clinic Error/404 Handling, OpenAPI Invisibility & Security Headers
  const webRoutes = [
    '/',
    '/login',
    '/kiosk/DHK-01',
    '/kiosk/CTG-01',
    '/kiosk/SYL-01',
    '/patient',
    '/reception',
    '/doctor',
    '/lab',
    '/billing',
    '/admin',
  ];

  for (const route of webRoutes) {
    const res = await fetch(`${WEB_URL}${route}`);
    const html = await res.text();
    assert(res.status === 200, `Web route ${route} returns HTTP 200`, `got ${res.status}`);
    assert(!html.includes('__next_error__'), `Web route ${route} has no Next.js error boundary`);
    assert(!/openapi|swagger/i.test(html), `Web route ${route} exposes zero OpenAPI/Swagger text`);
    assert(
      res.headers.get('x-frame-options') === 'DENY',
      `Web route ${route} enforces X-Frame-Options: DENY`,
    );
    assert(
      Boolean(res.headers.get('content-security-policy')),
      `Web route ${route} emits Content-Security-Policy`,
    );
    assert(!res.headers.get('x-powered-by'), `Web route ${route} omits X-Powered-By`);
  }

  const webDocs = await fetch(`${WEB_URL}/api/docs`);
  assert(webDocs.status === 404, 'Frontend /api/docs returns 404 (hidden from public UI)', `got ${webDocs.status}`);

  const favicon = await fetch(`${WEB_URL}/favicon.ico`);
  assert(favicon.status === 200, 'Frontend /favicon.ico returns HTTP 200 (zero console 404)', `got ${favicon.status}`);

  const web404 = await fetch(`${WEB_URL}/this-route-does-not-exist`);
  const web404Html = await web404.text();
  assert(
    web404.status === 404 && web404Html.includes('Page not found'),
    'Custom Mayo Clinic 404 page renders on unknown routes',
  );

  // 2. Backend Health & Public Endpoints (Zero PHI on Kiosk)
  const health = await apiReq('GET', '/health');
  assert(health.status === 200 && health.data.database === 'connected', 'API /health reports PostgreSQL connected');
  assert(
    (health.headers.get('cache-control') || '').includes('no-store'),
    'API emits Cache-Control: no-store for PHI protection',
  );

  const branches = await apiReq('GET', '/branches');
  assert(branches.status === 200 && branches.data.length === 3, 'GET /branches returns all 3 campuses');

  const today = new Date().toISOString().slice(0, 10);
  const doctors = await apiReq('GET', `/doctors?date=${today}`);
  assert(doctors.status === 200 && doctors.data.length >= 6, 'GET /doctors returns live specialist schedule');

  const catalog = await apiReq('GET', '/diagnostics/catalog');
  assert(catalog.status === 200 && catalog.data.length >= 8, 'GET /diagnostics/catalog returns diagnostic catalog');

  const kiosk = await apiReq('GET', '/queue/kiosk/DHK-01');
  const kioskSerialized = JSON.stringify(kiosk.data);
  assert(
    kiosk.status === 200 && !/Amina|Rafiqul|\+880|MRN-2026/i.test(kioskSerialized),
    'Public kiosk feed strips all patient PHI',
  );

  // 3. All 6 Roles Login, Workspace Data Access & Privilege-Escalation Blocks
  const roleMatrix = [
    ['patient@caregrid.health', 'PATIENT', '/appointments'],
    ['reception@caregrid.health', 'RECEPTIONIST', '/queue/live'],
    ['doctor@caregrid.health', 'DOCTOR', '/queue/live'],
    ['labtech@caregrid.health', 'LAB_TECH', '/diagnostics/orders'],
    ['pathologist@caregrid.health', 'PATHOLOGIST', '/diagnostics/orders'],
    ['admin@caregrid.health', 'SUPER_ADMIN', '/analytics/overview'],
  ];

  let patientToken = '';
  let adminToken = '';

  for (const [email, role, checkPath] of roleMatrix) {
    const login = await apiReq('POST', '/auth/login', {
      body: { email, password: 'CareGrid@2026' },
      origin: ALLOWED_ORIGIN,
    });
    assert(
      login.status === 200 && Boolean(login.data.accessToken) && login.data.user?.role === role,
      `Role ${role} login succeeds (${email})`,
    );
    const token = login.data.accessToken;
    if (role === 'PATIENT') patientToken = token;
    if (role === 'SUPER_ADMIN') adminToken = token;

    const me = await apiReq('GET', '/auth/me', { token });
    assert(me.status === 200 && me.data.email === email, `GET /auth/me verified for ${role}`);

    const probe = await apiReq('GET', checkPath, { token });
    assert(probe.status === 200, `${role} accesses ${checkPath}`);
  }

  for (const forbidden of ['/audit', '/analytics/overview', '/patients', '/notifications/outbox']) {
    const res = await apiReq('GET', forbidden, { token: patientToken });
    assert(res.status === 403, `PATIENT blocked (403) from ${forbidden}`, `got ${res.status}`);
  }

  // 4. Verified PDF Magic Bytes & Unapproved PDF Gate
  const patientOrders = await apiReq('GET', '/diagnostics/orders', { token: patientToken });
  const approvedOrder = patientOrders.data.find((o) => o.status === 'APPROVED_PUBLISHED');
  assert(Boolean(approvedOrder), 'Seeded patient has an APPROVED_PUBLISHED diagnostic order');
  if (approvedOrder) {
    const pdf = await apiReq('GET', `/diagnostics/orders/${approvedOrder.id}/report.pdf`, {
      token: patientToken,
    });
    const magic = Buffer.from(pdf.data).subarray(0, 5).toString('utf8');
    assert(
      pdf.status === 200 && pdf.ct.includes('application/pdf') && magic === '%PDF-',
      'Verified diagnostic PDF downloads with valid %PDF- binary header',
    );
  }

  // 5. Active Security Controls (Invalid JWT, No Auth, CSRF, SQLi UUID)
  const badJwt = await apiReq('GET', '/auth/me', { token: 'invalid.jwt.token' });
  assert(badJwt.status === 401, 'Malformed JWT rejected with 401');

  const noAuth = await apiReq('GET', '/patients');
  assert(noAuth.status === 401, 'Unauthenticated PHI route rejected with 401');

  const csrfEvil = await apiReq('POST', '/auth/refresh', { origin: 'https://evil.example.com' });
  assert(
    csrfEvil.status === 403 && csrfEvil.data.errorCode === 'CSRF_ORIGIN_MISMATCH',
    'Cross-site CSRF Origin rejected with 403 CSRF_ORIGIN_MISMATCH',
  );

  const sqliParam = await apiReq('GET', "/patients/' OR 1=1--", { token: adminToken });
  assert(sqliParam.status === 400, 'SQLi / malformed UUID param rejected with 400');

  // 6. Executive Analytics Date Ranges & Audit / Outbox
  for (const range of ['today', '7d', '30d', 'all']) {
    const analytics = await apiReq('GET', `/analytics/overview?range=${range}`, {
      token: adminToken,
    });
    assert(
      analytics.status === 200 && analytics.data.branchBreakdown?.length === 3,
      `Analytics overview works for range=${range}`,
    );
    if (range === 'all') {
      const validNumericBars = analytics.data.branchBreakdown.every(
        (b) =>
          Number.isFinite(Number(b.netBilled)) &&
          Number.isFinite(Number(b.netCollected)) &&
          Number.isFinite(Number(b.outstandingReceivables)),
      );
      assert(
        validNumericBars,
        'Analytics branchBreakdown exposes finite numeric netBilled/netCollected/outstandingReceivables for Recharts bars',
      );
    }
  }

  console.log(`\n[CareGrid SQA Summary] ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('[CareGrid SQA Fatal]', err);
  process.exit(1);
});
