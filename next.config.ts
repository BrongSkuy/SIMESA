import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  outputFileTracingIncludes: {
    "/api/library/books/*": ["./src/data/library-ebooks/**/*"],
    "/api/library/files/*": ["./src/data/library-ebooks/**/*"],
  },
  experimental: {
    turbopackFileSystemCacheForBuild: false,
  },
};

export default nextConfig;
