import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Dates print in local time; pin it so expected output is the same everywhere.
    env: { TZ: "UTC" },
    // These run beside the website's builds, and some start Node several times.
    // On CI one already took 3.2s of Vitest's default 5s. How soon a screen must
    // respond is checked separately, by waitFor in test/terminal.ts.
    testTimeout: 30_000,
  },
});
