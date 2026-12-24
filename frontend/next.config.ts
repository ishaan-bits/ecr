import type { NextConfig } from "next";

/**
 * Same-origin API proxy: the browser only ever talks to the Next.js origin,
 * and `/api/*` is forwarded to the Django backend so session cookies stay
 * first-party (no CORS, no token in localStorage).
 */
const API_PROXY_TARGET = process.env.API_PROXY_TARGET ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${API_PROXY_TARGET}/api/:path*/`,
      },
    ];
  },
};

export default nextConfig;
