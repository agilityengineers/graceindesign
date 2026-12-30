import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
// Old graceindesign.net paths → new routes (permanent 301s). Add entries from the old site's sitemap before cutover.
import redirects from "./src/lib/redirects.json";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    // Generated/stock imagery may be referenced remotely until fetched into public/media.
    remotePatterns: [
      { protocol: "https", hostname: "img.magnific.com" },
      { protocol: "https", hostname: "pikaso.cdnpk.net" },
      { protocol: "https", hostname: "**.etsystatic.com" },
      { protocol: "https", hostname: "**.cdninstagram.com" },
    ],
  },
  experimental: {
    // Allow a 100 MB PDF or video plus multipart fields and form metadata.
    serverActions: { bodySizeLimit: "110mb" },
    // middleware.ts matches /admin, so Next buffers admin request bodies for it — default cap is 10MB,
    // which truncates larger media uploads ("Unexpected end of form"). Keep in step with bodySizeLimit.
    middlewareClientMaxBodySize: "110mb",
  },
  serverExternalPackages: ["pg", "@replit/object-storage", "pdf-lib", "twilio", "@sendgrid/mail", "stripe"],
  async redirects() {
    return (redirects as { source: string; destination: string }[]).map((r) => ({ ...r, permanent: true }));
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Brand photos and logos: a week in the browser instead of a re-check on every page view. Give a changed file a new name.
        source: "/assets/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
      {
        source: "/auth/verify",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        // Private files (leads/, projects/) may be opened with a client's ?portal= token; never pass it on as a referrer.
        source: "/api/media/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

export default function config(phase: string): NextConfig {
  // Keep production builds from replacing files used by the running preview.
  return { ...nextConfig, distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next" };
}
