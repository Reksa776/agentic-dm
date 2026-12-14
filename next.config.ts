import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // @resvg/resvg-js ships a native binary; keep it out of the bundle.
  serverExternalPackages: ["@resvg/resvg-js"],
  // Satori reads bundled TTFs from disk at runtime.
  outputFileTracingIncludes: {
    "/**": ["./src/assets/fonts/**"],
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
