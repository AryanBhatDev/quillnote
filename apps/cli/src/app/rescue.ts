import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { configPath } from "../config.js";
import { toEditorText } from "../editor.js";
import type { Env } from "../context.js";
import type { OpenNote } from "../store/notes.js";

/*
 * Text that couldn't be saved to its note goes into a file of its own, away from
 * the notes, which may be on a full or read-only disk. The file is the reminder
 * too: quill mentions it at every start until the user moves or deletes it, and
 * never deletes it itself.
 */

const PREFIX = "quill-unsaved-";
/** Where to try, in order. The system empties the temporary folder at times, so it isn't first. */
const folders = (env: Env) => [...new Set([dirname(configPath(env)), env.TMPDIR || tmpdir(), env.HOME || homedir()])];

/** Writes the note to a new file and returns its path. */
export async function rescue(env: Env, note: OpenNote): Promise<string> {
  let problem: unknown;
  for (const folder of folders(env)) {
    let made: string | undefined;
    try {
      await mkdir(folder, { recursive: true });
      made = await mkdtemp(join(folder, PREFIX));
      const file = join(made, `${note.id}.md`);
      await writeFile(file, toEditorText(note), { mode: 0o600, flush: true });
      return file;
    } catch (error) {
      problem ??= error;
      // Half a file would look like the whole text.
      if (made) await rm(made, { recursive: true, force: true }).catch(() => {});
    }
  }
  throw problem;
}

/** The files from earlier that are still there. */
export async function rescued(env: Env): Promise<string[]> {
  const files = await Promise.all(
    folders(env).map(async (folder) => {
      const made = (await readdir(folder).catch(() => [])).filter((name) => name.startsWith(PREFIX));
      // Another user's can't be read, and isn't for this one.
      return Promise.all(made.map(async (name) => (await readdir(join(folder, name)).catch(() => [])).filter((file) => file.endsWith(".md")).map((file) => join(folder, name, file))));
    }),
  );
  return files.flat(2);
}
