import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const isExport = process.env.NEXT_OUTPUT === "export";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // NEXT_OUTPUT=export builds plain static files into out/ for static hosting.
  // Otherwise, a self-contained server for the Docker image; trace files from the
  // monorepo root so workspace dependencies are included.
  output: isExport ? "export" : "standalone",
  // An export always works in .next, whatever distDir says (there it names the
  // export folder). The server build gets its own folder, so the tests can
  // use both without one overwriting the other.
  ...(isExport ? {} : { distDir: ".next-server" }),
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  // The docs pages read folders of Markdown at build time, so tracing also picks
  // up the tests' made-up version and leftover test output. Keep both out of the image.
  outputFileTracingExcludes: { "/**": ["./e2e/**", "./test-results/**", "./playwright-report/**"] },
  // Don't write AGENTS.md into the app on `next dev` / `next build`.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
