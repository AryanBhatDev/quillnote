import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // NEXT_OUTPUT=export builds plain static files into out/ for AWS Amplify
  // (amplify.jsonc). Otherwise, a self-contained server for the Docker image
  // (#24); trace files from the monorepo root so workspace dependencies are included.
  output: process.env.NEXT_OUTPUT === "export" ? "export" : "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  // Don't write AGENTS.md into the app on `next dev` / `next build`.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
