import { join } from "node:path";
import { FORMATS, resolveConfig } from "../config.js";
import { UsageError } from "../errors.js";
import { DB_FILE } from "../store/open.js";
import type { Command } from "./command.js";
import { checkNotes, noJson } from "./formats.js";
import { parseArgs } from "./parse.js";

/** Kept so scripts written for 0.2, which could store notes as JSON or SQLite, get a clear answer. */
export const migrateCommand: Command = {
  name: "migrate",
  usage: "migrate",
  summary: "Check that your notes are in SQLite",
  options: [{ flags: "--to sqlite", description: "The format notes are kept in" }],
  examples: [{ command: "quill migrate --to sqlite", description: "Say where the notes are kept" }],

  async run(ctx, args) {
    const parsed = await parseArgs("migrate", args, (y) => y.option("to", { type: "string", requiresArg: true }));
    if (parsed.to === undefined) {
      throw new UsageError("Say which format to move notes to.", "Run quill migrate --to sqlite.");
    }
    if (!(FORMATS as readonly string[]).includes(parsed.to)) {
      throw new UsageError(`Unknown format "${parsed.to}".`, "Use --to sqlite.");
    }
    const { dir } = await resolveConfig(ctx.env, ctx.cwd);
    checkNotes(dir);
    if (parsed.to === "json") throw noJson();
    ctx.stdout.success(`Notes are already stored as sqlite in ${join(dir, DB_FILE)}. Nothing to do.`);
    return 0;
  },
};
