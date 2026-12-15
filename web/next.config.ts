import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Next would otherwise write its own AGENTS.md into this folder.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // This folder is the whole website. Without this, Next can pick up a lockfile
  // from a parent folder and treat that as the project root.
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
