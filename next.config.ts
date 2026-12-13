import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Solo para el instalador de escritorio (desktop/scripts/dist.cjs).
  ...(process.env.ORBIX_DESKTOP === "1"
    ? {
        output: "standalone" as const,
        outputFileTracingExcludes: { "/*": ["desktop/**/*", "tools/**/*", "scripts/**/*", ".env*"] },
      }
    : {}),
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
