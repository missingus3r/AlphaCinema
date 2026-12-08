import type { NextConfig } from "next";
import origins from "./src/lib/origins.json";

const isDev = process.env.NODE_ENV !== "production";
const peertube = (process.env.PEERTUBE_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean)
  .map((h) => `https://${h}`);
const FRAME_ORIGINS = [...origins.frame, ...peertube];
const MEDIA_ORIGINS = origins.media;

// CSP con lista cerrada de reproductores (sección 10): nunca `*` en frame-src ni media-src.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://upload.wikimedia.org https://commons.wikimedia.org https://thumb.wikimedia.org https://archive.org https://*.archive.org https://i.ytimg.com",
  `media-src ${MEDIA_ORIGINS.join(" ")}`,
  `frame-src ${FRAME_ORIGINS.join(" ")}`,
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // El reproductor vive ahora en la ficha; los enlaces viejos (con ?opcion=…) siguen andando.
  async redirects() {
    return [{ source: "/ver/:slug", destination: "/titulo/:slug", permanent: true }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
