import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: __dirname,
  experimental: {
    agentUpgrade: "security",
  },
  // The Stash Scan icon index is built before `next build`
  // (scripts/build-stash-scan-index.ts) and read at runtime, so tracing cannot
  // see it. Ship it with the scan route, and keep the image caches out.
  outputFileTracingIncludes: {
    "/api/stash-scan": ["./.stash-scan/*.bin"],
  },
  outputFileTracingExcludes: {
    "*": ["./.cache/**", "./.next/cache/**"],
  },
  async rewrites() {
    // Stash Scan off at build time: serve the 503 page in place of the scan
    // pages. Done here, not in proxy.ts, so /scan runs no function when it's on.
    const beforeFiles =
      process.env.NEXT_PUBLIC_STASH_SCAN_ENABLED === "true"
        ? []
        : ["/scan", "/scan/demo"].map((source) => ({
            source,
            destination: "/scan-unavailable",
          }));

    if (process.env.NODE_ENV !== "development") {
      return { beforeFiles };
    }

    return { beforeFiles, afterFiles: [
      {
        source: "/api/submit-feedback",
        destination: "http://127.0.0.1:8787/api/submit-feedback",
      },
      {
        source: "/api/recipe-feedback",
        destination: "http://127.0.0.1:8787/api/recipe-feedback",
      },
      {
        source: "/api/base-value-lab",
        destination: "http://127.0.0.1:8787/api/base-value-lab",
      },
      {
        source: "/auth/:path*",
        destination: "http://127.0.0.1:8787/auth/:path*",
      },
      {
        source: "/api/recipe-submissions",
        destination: "http://127.0.0.1:8787/api/recipe-submissions",
      },
    ] };
  },
  // Add cache headers for the /404 page to maximize Edge caching
  async headers() {
    return [
      {
        source: "/404",
        headers: [
          {
            key: "Cache-Control",
            value:
              "public, s-maxage=31536000, stale-while-revalidate=31536000, immutable",
          },
          {
            key: "CDN-Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
          {
            key: "Vercel-CDN-Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // The Stash Scan index: its name holds a content hash.
        source: "/stash-scan/:file(index-.*\\.bin)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
};

export default nextConfig;
