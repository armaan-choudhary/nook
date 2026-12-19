import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig = (phase: string): NextConfig => ({
  ...(process.env.NOOK_STATIC_EXPORT === "1" ? { output: "export" as const } : {}),
  // A production build must not replace the running dev server's chunks.
  distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
  // The fixture module initializes a sample store on import, even if unused.
  webpack(config, { dev, webpack }) {
    if (!dev) {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(
        /fixtures\/fixtureApiClient$/,
        path.resolve("src/fixtures/disabled.ts"),
      ));
    }
    return config;
  },
  reactStrictMode: true,
  devIndicators: false,
  images: {
    unoptimized: true,
  },
});

export default nextConfig;
