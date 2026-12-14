import { existsSync } from "node:fs";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { FORMATS, type Format, isPermissionError, prepareFolder, readConfig, resolveConfig, writeConfig } from "../config.js";
import { QuillError, UsageError } from "../errors.js";
import type { Note } from "../note.js";
import { notesFile, storeFor } from "../store/formats.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";

export const migrateCommand: Command = {
  name: "migrate",
  usage: "migrate",
  summary: "Move your notes to JSON or SQLite",
  options: [{ flags: "--to json|sqlite", description: "The format to move notes to (the old file is kept)" }],
  examples: [
    { command: "quill migrate --to sqlite", description: "Move notes into notes.db" },
    { command: "quill migrate --to json", description: "Move notes back into notes.json" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("migrate", args, (y) => y.option("to", { type: "string", requiresArg: true }));
    const to = parsed.to;
    if (to === undefined) {
      throw new UsageError("Say which format to move notes to.", "Run quill migrate --to sqlite or quill migrate --to json.");
    }
    if (!(FORMATS as readonly string[]).includes(to)) {
      throw new UsageError(`Unknown format "${to}".`, "Use --to json or --to sqlite.");
    }
    const target = to as Format;

    const { dir, format: from, source } = await resolveConfig(ctx.env, ctx.cwd);
    const saved = await readConfig(ctx.env);
    if (source === "env" && saved?.dir !== dir) {
      throw new QuillError(
        "quill migrate switches the format in your config, which NOTE_DIR folders share.",
        `Run it without NOTE_DIR, or first save the folder with quill config --dir ${dir}.`,
      );
    }

    const fromFile = notesFile(from, dir);
    const toFile = notesFile(target, dir);
    if (target === from) {
      ctx.stdout.success(`Notes are already stored as ${target} in ${fromFile}. Nothing to do.`);
      return 0;
    }

    // Order matters: the config only switches once the new file is complete, and
    // the old file is only renamed after that, so every step leaves a readable notes file.
    const notes = await storeFor(from, dir).list();
    await prepareFolder(dir);
    await writeCopy(dir, target, notes, toFile);
    await writeConfig(ctx.env, { dir, format: target });
    const backup = existsSync(fromFile) ? await moveAside(fromFile) : undefined;

    ctx.stdout.success(`Moved ${notes.length} ${notes.length === 1 ? "note" : "notes"} to ${target} in ${toFile}`);
    if (backup) ctx.stdout.line(`  ${ctx.stdout.style.dim(`The old file is kept as ${backup}`)}`);
    return 0;
  },
};

/** Writes `notes` in `format` to a staging folder, checks it reads back the same, then renames it into place. */
async function writeCopy(dir: string, format: Format, notes: readonly Note[], toFile: string): Promise<void> {
  let staging: string;
  try {
    staging = await mkdtemp(join(dir, ".quill-migrate-"));
  } catch (error) {
    if (isPermissionError(error)) {
      throw new QuillError(`Can't write to ${dir}.`, "Fix the folder's permissions, then run quill migrate again.");
    }
    throw error;
  }
  try {
    const store = storeFor(format, staging);
    await store.import(notes);
    if (!isDeepStrictEqual(byId(await store.list()), byId(notes))) {
      throw new QuillError(
        `The ${format} copy didn't match your notes, so nothing was changed.`,
        "Your notes are untouched. Run the command again with --debug and report what it prints.",
      );
    }
    // A notes file already there (e.g. from an interrupted run) is kept, not overwritten.
    if (existsSync(toFile)) await moveAside(toFile);
    await rename(join(staging, basename(toFile)), toFile);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

const byId = (notes: readonly Note[]) => [...notes].sort((a, b) => a.id.localeCompare(b.id));

/** Renames `file` to `file.bak` (or `.bak.2`, `.bak.3`, … if taken) and returns the new path. */
async function moveAside(file: string): Promise<string> {
  let backup = `${file}.bak`;
  for (let n = 2; existsSync(backup); n++) backup = `${file}.bak.${n}`;
  await rename(file, backup);
  return backup;
}
