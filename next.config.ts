import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  agentRules: false,
  // The rally game is a prebuilt static app in public/rally.
  async rewrites() {
    return [{ source: '/rally', destination: '/rally/index.html' }];
  },
  async headers() {
    return [
      {
        source: '/rally/assets/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=604800',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
