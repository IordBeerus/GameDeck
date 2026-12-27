import type { NextConfig } from "next";

const githubImageHosts = [
  "raw.githubusercontent.com",
  "user-images.githubusercontent.com",
  "private-user-images.githubusercontent.com",
  "repository-images.githubusercontent.com",
  "avatars.githubusercontent.com",
  "cloud.githubusercontent.com",
  "camo.githubusercontent.com",
  "opengraph.githubassets.com",
  "github.com",
];

const nextConfig: NextConfig = {
  output: "standalone",
  devIndicators: false,
  // Runtime data and dev caches never ship inside the server bundle.
  outputFileTracingExcludes: { "*": ["storage/**", ".cache/**", "seed/catalog-snapshot.json", "tests/**", "test-results/**"] },
  poweredByHeader: false,
  // Don't write AGENTS.md / upgrade notes into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  reactStrictMode: true,
  serverExternalPackages: ["pg", "tar", "playwright-core"],
  images: {
    remotePatterns: githubImageHosts.map((hostname) => ({ protocol: "https" as const, hostname })),
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
