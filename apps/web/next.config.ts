import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  ...(process.env.NOOK_STATIC_EXPORT === "1" ? { output: "export" as const } : {}),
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
};

export default nextConfig;
