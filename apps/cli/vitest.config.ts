import { defineConfig } from "vitest/config";

export default defineConfig({
  // Dates print in local time; pin it so expected output is the same everywhere.
  test: { include: ["test/**/*.test.ts"], env: { TZ: "UTC" } },
});
