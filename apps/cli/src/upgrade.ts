import { existsSync } from "node:fs";
import { join } from "node:path";
import { readConfig, type Resolved, writeConfig } from "./config.js";
import type { Context, Env } from "./context.js";
import { QuillError } from "./errors.js";
import { ASIDE_FILE, type Moved, moveNotes, oldNotes } from "./store/move.js";
import { type Notes, openNotes } from "./store/notes.js";
import { DB_FILE, JSON_FILE_0_2, NotMoved } from "./store/open.js";

/** Opens the notes. If they're from 0.2, asks on a terminal whether to move them, and otherwise fails saying which command does. */
export async function openOrMove(ctx: Context, config: Resolved): Promise<Notes> {
  const { dir } = config;
  const notes = openNotes(dir);
  try {
    notes.check();
  } catch (error) {
    if (!(error instanceof NotMoved)) throw error;
    if (!ctx.interactive) throw error;
    const { count, files } = oldNotes(dir);
    // Loaded only when asking, as every command loads this file and the prompts bring Ink.
    const { confirmMove } = await import("./prompts/index.js");
    if (!(await confirmMove(ctx.ui, count, files))) {
      throw new QuillError(
        "Your notes weren't moved, and nothing was changed.",
        "Run quill again when you're ready, or keep using them with npm install -g quillnote@0.2.",
      );
    }
    await move(ctx, dir);
  }
  await settleFormat(ctx.env, dir);
  return notes;
}

/** Moves the notes and says what happened, where the old file is, and how to go back. */
export async function move(ctx: Context, dir: string): Promise<void> {
  // Thousands of notes take a few seconds.
  if (ctx.interactive) ctx.stdout.line("Moving your notes…");
  const moved = moveNotes(dir);
  await settleFormat(ctx.env, dir);
  const saved = await readConfig(ctx.env).catch(() => undefined);
  report(ctx, dir, moved, saved?.dir === dir);
}

/**
 * Makes the config say "sqlite" once the folder has no notes.json. With "json",
 * going back to 0.2 would show an empty list instead of saying the notes are
 * from a newer version.
 */
export async function settleFormat(env: Env, dir: string): Promise<void> {
  try {
    const saved = await readConfig(env);
    if (saved?.format === "json" && saved.dir === dir && !existsSync(join(dir, JSON_FILE_0_2))) {
      await writeConfig(env, { ...saved, format: "sqlite" });
    }
  } catch {
    // It only matters to 0.2, and the notes are fine.
  }
}

const count = (n: number) => `${n} ${n === 1 ? "note" : "notes"}`;

function report({ stdout }: Context, dir: string, { total, files, updated, renamed, unknown, included }: Moved, inConfig: boolean): void {
  const live = join(dir, DB_FILE);
  const line = (text: string) => stdout.line(`  ${text}`);
  if (files.length === 0) {
    stdout.success(`Your notes have already been moved to ${live}.`);
    return;
  }
  stdout.success(`Moved ${count(total)} to ${live}. Each one was checked against the original.`);
  if (updated > 0) line(`${count(updated)} changed in 0.2 since the last move, so the newer text was used.`);
  if (renamed.length > 0) {
    line(`${count(renamed.length)} differed from the one here with the same id. Both are kept, with a new id for:`);
    for (const { from, to } of renamed) line(`  ${from} → ${to}`);
  }
  if (unknown.length > 0) line(`Fields quill doesn't use (${unknown.join(", ")}) are only in the backup.`);
  if (included) line(`The notes from before you went back to 0.2 are here too. Their file is now ${included}`);
  for (const { file, backup } of files) line(`Your old file is kept, unchanged, as ${backup}`);
  line("");
  line("To go back to 0.2 (without notes written from now on, until you move again), close quill, then run:");
  line("  npm install -g quillnote@0.2");
  // -n, so that running these twice can't write over notes.
  const aside = join(dir, ASIDE_FILE);
  // After a crash the newest notes are only in the -wal file, and 0.2 would mix it into its own.
  line(`  test -e ${quote(aside)} || mv -n ${quote(`${live}-wal`)} ${quote(`${aside}-wal`)} 2>/dev/null`);
  line(`  mv -n ${quote(live)} ${quote(aside)}`);
  for (const { file, backup } of files) line(`  cp -n ${quote(backup)} ${quote(file)}`);
  // 0.2 uses JSON when it has no config.
  if (inConfig && files.every(({ file }) => file.endsWith(JSON_FILE_0_2))) line("  quill config --format json");
}

const quote = (path: string) => (/^[\w./~-]+$/.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`);
