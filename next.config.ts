import type { NextConfig } from "next";

// Leave NEXT_PUBLIC_BASE_PATH unset to serve from the root. Set it only to host the app under a sub-path of another domain.
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/+$/, "");

// Files read from disk at request time must be bundled with the server functions.
const runtimeFiles = ["./data/**/*", "./migrations/**/*"];

const nextConfig: NextConfig = {
  ...(basePath && { basePath }),
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  outputFileTracingIncludes: { "/**/*": runtimeFiles, "/api/**/*": runtimeFiles },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
};

export default nextConfig;
