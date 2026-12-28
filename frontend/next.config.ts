import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ['192.168.8.100', '*.trycloudflare.com'],
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    const backendOrigin = (
      process.env.BACKEND_INTERNAL_URL ?? 'http://127.0.0.1:8000'
    ).replace(/\/$/, '');
    return [
      {
        source: '/api/:path*',
        destination: `${backendOrigin}/api/:path*`,
      },
      {
        source: '/sanctum/:path*',
        destination: `${backendOrigin}/sanctum/:path*`,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
