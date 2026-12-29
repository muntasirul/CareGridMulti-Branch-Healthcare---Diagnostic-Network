import type { NextConfig } from 'next';

const backendUrl = process.env.BACKEND_URL?.replace(/\/+$/, '');

const nextConfig: NextConfig = {
  transpilePackages: ['@caregrid/shared'],
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  async rewrites() {
    if (!backendUrl) return [];
    // Same-origin proxy on Vercel so HttpOnly refresh cookies stay first-party in Safari/Chrome
    return [
      {
        source: '/api/v1/:path*',
        destination: `${backendUrl}/api/v1/:path*`,
      },
      {
        source: '/api/docs',
        destination: `${backendUrl}/api/docs`,
      },
      {
        source: '/api/docs/:path*',
        destination: `${backendUrl}/api/docs/:path*`,
      },
      {
        source: '/api/docs-json',
        destination: `${backendUrl}/api/docs-json`,
      },
    ];
  },
};

export default nextConfig;
