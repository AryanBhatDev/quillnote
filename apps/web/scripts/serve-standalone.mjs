// Serves the production build the way the Docker image does: Next's
// standalone server with .next-server/static and public/ copied next to it. Used by
// Playwright's webServer, since `next start` doesn't support output: standalone.
//
//   PORT=3100 node scripts/serve-standalone.mjs
import { cpSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../", import.meta.url));
const standalone = `${app}.next-server/standalone/apps/web/`;
if (!existsSync(`${standalone}server.js`)) {
  console.error("No standalone build: run `pnpm build` first.");
  process.exit(1);
}
cpSync(`${app}.next-server/static`, `${standalone}.next-server/static`, { recursive: true });
cpSync(`${app}public`, `${standalone}public`, { recursive: true });

// Not the shell's HOSTNAME (often the machine name): Playwright waits on localhost.
process.env.HOSTNAME = "localhost";
await import(`${standalone}server.js`);
