import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Solo para el instalador de escritorio (desktop/scripts/dist.cjs).
  ...(process.env.ORBIX_DESKTOP === "1"
    ? {
        output: "standalone" as const,
        outputFileTracingExcludes: { "/*": ["desktop/**/*", "tools/**/*", "scripts/**/*", ".env*"] },
      }
    // En la web, el botón de migraciones necesita los archivos SQL dentro del servidor publicado.
    : { outputFileTracingIncludes: { "/api/programador/migraciones": ["./prisma/migrations/**/*"] } }),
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
