import { join } from "node:path";
import { FORMATS, resolveConfig } from "../config.js";
import { UsageError } from "../errors.js";
import { DB_FILE, NotMoved } from "../store/open.js";
import { move, settleFormat } from "../upgrade.js";
import type { Command } from "./command.js";
import { checkNotes, noJson } from "./formats.js";
import { parseArgs } from "./parse.js";

/** Moves notes from 0.2 without asking, because running it is the answer. With none, it says where the notes are. */
export const migrateCommand: Command = {
  name: "migrate",
  usage: "migrate",
  summary: "Move notes from Quillnote 0.2 to the new format",
  options: [{ flags: "--to sqlite", description: "The format notes are kept in" }],
  examples: [{ command: "quill migrate --to sqlite", description: "Move them, and keep the old file as a backup" }],

  async run(ctx, args) {
    const parsed = await parseArgs("migrate", args, (y) => y.option("to", { type: "string", requiresArg: true }));
    if (parsed.to === undefined) {
      throw new UsageError("Say which format to move notes to.", "Run quill migrate --to sqlite.");
    }
    if (!(FORMATS as readonly string[]).includes(parsed.to)) {
      throw new UsageError(`Unknown format "${parsed.to}".`, "Use --to sqlite.");
    }
    const { dir } = await resolveConfig(ctx.env, ctx.cwd);
    try {
      checkNotes(dir);
    } catch (error) {
      if (!(error instanceof NotMoved) || parsed.to === "json") throw error;
      await move(ctx, dir);
      return 0;
    }
    await settleFormat(ctx.env, dir);
    if (parsed.to === "json") throw noJson();
    ctx.stdout.success(`Notes are already stored as sqlite in ${join(dir, DB_FILE)}. Nothing to do.`);
    return 0;
  },
};
