import type { NextConfig } from 'next';

const backendUrl = process.env.BACKEND_URL?.replace(/\/+$/, '');
const wsUrl = process.env.NEXT_PUBLIC_WS_URL?.replace(/\/+$/, '');
const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '');
const isProduction = process.env.NODE_ENV === 'production';
const isHttpsDeploy =
  process.env.VERCEL === '1' || process.env.FORCE_HTTPS === 'true';

function buildConnectSources(): string {
  const sources = new Set<string>(["'self'"]);
  const candidates = [backendUrl, wsUrl, apiUrl];
  if (!isHttpsDeploy) {
    candidates.push('http://localhost:4000');
  }
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      sources.add(parsed.origin);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      sources.add(`${wsProto}//${parsed.host}`);
    } catch {
      // Ignore relative paths like /api/v1
    }
  }
  return Array.from(sources).join(' ');
}

function buildContentSecurityPolicy(): string {
  const scriptSrc = isProduction
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

  const directives = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${buildConnectSources()}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Only enforce HTTPS upgrade on deployed HTTPS hosts (never break local http://localhost:4000 API calls)
    ...(isHttpsDeploy ? ['upgrade-insecure-requests'] : []),
  ];
  return directives.join('; ');
}

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: buildContentSecurityPolicy() },
  ...(isHttpsDeploy
    ? [
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=63072000; includeSubDomains; preload',
        },
      ]
    : []),
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), browsing-topics=()',
  },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  transpilePackages: ['@caregrid/shared'],
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: SECURITY_HEADERS,
      },
    ];
  },
  async rewrites() {
    if (!backendUrl) return [];
    // Same-origin proxy for /api/v1/* so HttpOnly refresh cookies remain first-party.
    // OpenAPI / Swagger docs are intentionally NOT proxied on the public frontend domain.
    return [
      {
        source: '/api/v1/:path*',
        destination: `${backendUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
