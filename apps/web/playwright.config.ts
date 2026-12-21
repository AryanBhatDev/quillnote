import { defineConfig, devices } from "@playwright/test";
import { PORT, SITE_PORT, VERSIONS_PORT } from "./e2e/servers";

const viewports = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
} as const;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: (["desktop", "phone"] as const).flatMap((size) =>
    (["dark", "light"] as const).map((colorScheme) => ({
      name: `${size}-${colorScheme}`,
      use: {
        ...devices["Desktop Chrome"],
        viewport: viewports[size],
        colorScheme,
        ...(size === "phone" ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {}),
      },
    })),
  ),
  // Serves the production build as the Docker image runs it (standalone
  // server); `turbo test` builds the app first.
  webServer: [
    {
      command: `node scripts/serve-standalone.mjs`,
      env: { PORT: String(PORT) },
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    ...[
      { folder: "site", port: SITE_PORT },
      { folder: "versions", port: VERSIONS_PORT },
    ].map(({ folder, port }) => ({
      command: `node scripts/serve-export.mjs .exports/${folder}`,
      env: { PORT: String(port) },
      url: `http://localhost:${port}`,
      reuseExistingServer: !process.env.CI,
    })),
  ],
});
