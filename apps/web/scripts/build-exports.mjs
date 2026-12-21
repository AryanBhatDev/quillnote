// Builds the static exports the browser tests use, into .exports/:
//
//   site       what scripts/deploy-site.sh uploads
//   versions   the same, plus the made-up docs version in e2e/fixtures/docs,
//              which makes 0.2 an earlier version
//
// One after the other, because every export is built in .next and out.
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../", import.meta.url));
rmSync(`${app}.exports`, { recursive: true, force: true });
mkdirSync(`${app}.exports`);
for (const [name, fixture] of [["site", ""], ["versions", "1"]]) {
  execFileSync("pnpm", ["run", "build"], {
    cwd: app,
    stdio: "inherit",
    env: { ...process.env, NEXT_OUTPUT: "export", DOCS_FIXTURE: fixture },
  });
  renameSync(`${app}out`, `${app}.exports/${name}`);
}
