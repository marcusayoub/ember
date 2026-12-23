import type { NextConfig } from "next";

// One id per build, shared with build workers through the environment. It names the build
// (so scripts/start.mjs can keep each build in its own folder) and turns on version skew
// protection: a page open from an older build reloads itself instead of failing.
process.env.NEXT_DEPLOYMENT_ID ||= `b${Date.now().toString(36)}`;
const buildId = process.env.NEXT_DEPLOYMENT_ID;

const nextConfig: NextConfig = {
  output: "standalone",
  deploymentId: buildId,
  generateBuildId: () => buildId,
  serverExternalPackages: ["better-sqlite3", "@node-rs/argon2", "unpdf", "linkedom", "web-push"],
  poweredByHeader: false,
  // Never let user data, test output or secrets into the server bundle.
  // Ember's skill guides are read from disk at run time.
  outputFileTracingIncludes: {
    "/*": ["./src/agent/skills/*.md"],
  },
  outputFileTracingExcludes: {
    "/*": ["./data/**", "./test-data/**", "./test-results/**", "./playwright-report/**", "./screenshots/**", "./.env*", "./e2e/**", "./tests/**", "./.next-run/**"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: { bodySizeLimit: "26mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "microphone=(self), camera=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
