import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: "/crdt-lab",
  images: { unoptimized: true },
  // The committed scenario corpus lives beside the Rust crate that replays it.
  turbopack: { root: path.join(import.meta.dirname, "..") },
};

export default nextConfig;
