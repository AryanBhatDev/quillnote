import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { expect, it } from "vitest";
import { licenses } from "../packaging/licenses.js";
import { hostPlatform } from "../packaging/platforms.js";
import { tempDir } from "./helpers.js";

it("the licence list covers OpenTUI's native library, with patents, authors and where FFmpeg's source is", async () => {
  const native = createRequire(import.meta.resolve("@opentui/core")).resolve(`@opentui/core-${hostPlatform().id}`);
  const text = await licenses([native]);
  for (const file of ["LICENSE-FFMPEG", "FFMPEG-SOURCE.md", "PATENTS-LIBWEBP", "AUTHORS-LIBWEBP"]) {
    expect(text).toContain((await readFile(join(native, "..", file), "utf8")).trim());
  }
});

it("a bundled package without a licence stops the build", async () => {
  const folder = join(await tempDir(), "node_modules/unlicensed");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "package.json"), '{"name":"unlicensed","version":"1.0.0"}');
  await expect(licenses([join(folder, "index.js")])).rejects.toThrow("has no licence file");
});
