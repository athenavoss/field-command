import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['better-sqlite3'],
  allowedDevOrigins: ['192.168.4.27', 'father-alternatives-kijiji-morning.trycloudflare.com'],
};

export default nextConfig;
