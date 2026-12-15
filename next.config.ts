import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  outputFileTracingIncludes: {
    "/api/library/books/*": ["./src/data/library-ebooks/**/*"],
    "/api/library/files/*": ["./src/data/library-ebooks/**/*"],
    "/api/lms/files/*": ["./src/data/lms-samples/**/*"],
    "/api/mading/files/*": ["./src/data/mading-samples/**/*"],
  },
  experimental: {
    turbopackFileSystemCacheForBuild: false,
  },
};

export default nextConfig;
