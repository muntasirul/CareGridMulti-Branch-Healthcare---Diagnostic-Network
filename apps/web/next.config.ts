import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@caregrid/shared'],
  reactStrictMode: true,
};

export default nextConfig;
