// PROTOTYPE, throwaway (#33). Writes a benchmark target file for each compiled program in dist/.
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";

export async function writeTarget(program: string): Promise<string> {
  const name = basename(program);
  const path = join(import.meta.dir, "targets", `${name}.json`);
  const target = {
    name: `prototype ${name}`,
    collection: "sqlite",
    prepare: [program, "import", "{notes}/notes.db", "{home}/prototype.db"],
    command: [program],
    env: { QUILL_DB: "{home}/prototype.db" },
    files: {},
    installed: [program],
    keys: {
      down: "j",
      up: "k",
      first: "g",
      last: "G",
      quit: "q",
      search: { open: "/", shows: "esc clear", prompt: "/ ", close: "\x1b" },
      edit: { open: "\r", shows: "EDITING", close: "\x1b" },
      typing: { start: "\r\x1b[A", nextLine: "\r" },
    },
  };
  await Bun.write(path, `${JSON.stringify(target, null, 2)}\n`);
  return path;
}

if (import.meta.main) {
  for (const name of await readdir(join(import.meta.dir, "dist"))) {
    if (!name.endsWith(".bun-build")) console.log(await writeTarget(`{here}/../dist/${name}`));
  }
}
