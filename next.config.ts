import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Pin the workspace root to THIS project directory.
  // Without this, a stray package-lock.json in a parent folder (D:\my python)
  // makes Turbopack infer the wrong root, which breaks API route resolution
  // in `next dev` — e.g. /api/auth/me and /api/get-products return 404,
  // so login/profile and product pages fail to load.
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
