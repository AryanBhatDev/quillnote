import { defineConfig, devices } from "@playwright/test";

// Override with PW_PORT when several checkouts run e2e at once (reuseExistingServer would hit the wrong app).
const PORT = Number(process.env.PW_PORT ?? 3100);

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
  webServer: {
    command: `node scripts/serve-standalone.mjs`,
    env: { PORT: String(PORT) },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
