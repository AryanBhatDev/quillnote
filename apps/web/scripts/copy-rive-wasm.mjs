// Copies the Rive runtime's wasm into public/ so the hero scene loads it from
// this origin (the runtime defaults to unpkg/jsdelivr). Runs before `next
// build` and `next dev`; the copies are gitignored and always match the
// installed runtime.
import { copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const publicDir = fileURLToPath(new URL("../public/", import.meta.url));

for (const file of ["rive.wasm", "rive_fallback.wasm"]) {
  copyFileSync(require.resolve(`@rive-app/canvas-advanced/${file}`), `${publicDir}${file}`);
}
