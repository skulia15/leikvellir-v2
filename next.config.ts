/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
import { env } from "./src/env.js";

import type { NextConfig } from "next";

const config: NextConfig = {
  // Transpile packages that need special handling with Turbopack/pnpm
  transpilePackages: ["fridagar"],

  // Cloudflare Workers build (`pnpm cf:build`) only:
  // - sharp is a native module that Next always externalises and Workers cannot
  //   load, so swap in a stub that throws. Blur placeholders are then skipped at
  //   runtime (image-blur catches).
  // - postgres.js's Node build upgrades its socket via node:tls, which workerd
  //   cannot do (connections hang until CONNECT_TIMEOUT). Use its Workers build,
  //   whose `cloudflare:sockets` import is served by a shim (scripts/cf-postbuild.mjs).
  ...(process.env.CF_WORKERS_BUILD === "1"
    ? {
        turbopack: {
          resolveAlias: {
            sharp: "./src/lib/stubs/sharp-unavailable.ts",
            postgres: "./node_modules/postgres/cf/src/index.js",
            "cloudflare:sockets": "./src/lib/stubs/cloudflare-sockets.ts",
          },
        },
      }
    : {}),
  
  images: {
    // Enable modern image formats for better compression
    formats: ['image/avif', 'image/webp'],
    // Optimize image quality vs file size
    minimumCacheTTL: 31536000, // 1 year cache
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    remotePatterns: [
      // Vercel Blob Storage (playground images)
      {
        protocol: "https",
        hostname: "*.public.blob.vercel-storage.com",
      },
      // OAuth provider avatars
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "cdn.discordapp.com",
      },
      {
        protocol: "https",
        hostname: "platform-lookaside.fbsbx.com",
      },
      // External playground images
      {
        protocol: "https",
        hostname: "www.oskarsson.is",
      },
      // Allow localhost for development
      ...(process.env.NODE_ENV === "development"
        ? [
            { protocol: "http" as const, hostname: "localhost" },
          ]
        : []),
    ],
  },
  // Enable TypeScript support for React 18 with Pages Router
  // While using React 19 with App Router
  experimental: {
    // Disable client-side router cache in dev for fresh data on every navigation
    staleTimes:
      process.env.NODE_ENV === "development"
        ? { dynamic: 0, static: 0 }
        : { dynamic: 30, static: 180 },
  },
  
  // Modern browser targeting to reduce polyfills
  compiler: {
    // Remove console logs in production, preserving error and warn logs
    removeConsole:
      process.env.NODE_ENV === "production"
        ? { exclude: ["error", "warn"] }
        : false,
  },

  // Security and cache headers
  async headers() {
    const isDev = process.env.NODE_ENV === "development";
    const contentSecurityPolicy = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline' https://api.mapbox.com https://fonts.googleapis.com",
      "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com https://www.oskarsson.is https://avatars.githubusercontent.com https://lh3.googleusercontent.com https://cdn.discordapp.com https://platform-lookaside.fbsbx.com https://api.mapbox.com https://*.tiles.mapbox.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      `connect-src 'self' https://api.mapbox.com https://events.mapbox.com https://*.tiles.mapbox.com https://eu.i.posthog.com https://eu-assets.i.posthog.com https://*.public.blob.vercel-storage.com blob:${isDev ? " ws: wss:" : ""}`,
      "worker-src 'self' blob:",
      "child-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://accounts.google.com https://discord.com https://www.facebook.com https://github.com",
      "frame-ancestors 'none'",
      ...(isDev ? [] : ["upgrade-insecure-requests"]),
    ].join("; ");

    return [
      // Security headers for all routes
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
      // Cache static assets (JS, CSS, images) for 1 year
      {
        source: "/_next/static/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // Cache images optimized by Next.js for 1 year
      {
        source: "/_next/image/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // Cache PostHog static assets for longer (1 week)
      {
        source: "/ingest/static/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=86400",
          },
        ],
      },
      // Cache public assets (favicon, manifest, etc.) for 1 week
      {
        source: "/(favicon.ico|icon.png|manifest.json|robots.txt|sitemap.xml)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=86400",
          },
        ],
      },
      // Home map placeholders: unhashed names, regenerated rarely
      {
        source: "/map/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=86400",
          },
        ],
      },
      // Cache font files for 1 year
      {
        source: "/fonts/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // No Cache-Control override for /playground(s): ISR sets `s-maxage` so the CDN can cache
      // them. (max-age=0 never affected bfcache; only no-store does.)
    ];
  },

  // PostHog rewrites to proxy analytics requests
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: "https://eu-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://eu.i.posthog.com/:path*",
      },
      {
        source: "/ingest/decide",
        destination: "https://eu.i.posthog.com/decide",
      },
    ];
  },

  // This is required to support PostHog trailing slash API requests
  skipTrailingSlashRedirect: true,
};

export default config;
