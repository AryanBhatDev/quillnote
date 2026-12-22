import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { copyText, readClipboard } from "../src/clipboard.js";
import { tempDir } from "./helpers.js";

it("macOS's tools are told that text is UTF-8, whatever the shell's locale is", async () => {
  const bin = await tempDir();
  const clipboard = join(bin, "clipboard");
  // As the real ones do: in the C locale, a letter outside ASCII is lost.
  const convert = `case "$LC_ALL" in *UTF-8) /bin/cat;; *) LC_ALL=C /usr/bin/tr '\\200-\\377' '?';; esac`;
  await writeFile(join(bin, "pbcopy"), `#!/bin/sh\n{ ${convert}; } > '${clipboard}'\n`, { mode: 0o755 });
  await writeFile(join(bin, "pbpaste"), `#!/bin/sh\n{ ${convert}; } < '${clipboard}'\n`, { mode: 0o755 });
  const env = { PATH: bin, LC_ALL: "C" };
  expect(await copyText("é 漢字", { env, platform: "darwin", write: () => {} })).toBe("system");
  expect(readClipboard(env, "darwin")).toBe("é 漢字");
});
