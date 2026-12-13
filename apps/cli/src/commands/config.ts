import { expandPath, readConfig, writeConfig } from "../config.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";

export const configCommand: Command = {
  name: "config",
  usage: "config",
  summary: "Show or change where notes live and in what format",
  options: [{ flags: "--dir <path>", description: "Keep notes in this folder (created if missing)" }],
  examples: [{ command: "quill config --dir ~/Notes", description: "Keep notes in ~/Notes" }],

  async run(ctx, args) {
    const parsed = await parseArgs("config", args, (y) => y.option("dir", { type: "string" }));
    const saved = await readConfig(ctx.env);
    if (parsed.dir !== undefined) {
      const dir = expandPath(parsed.dir, ctx.env, ctx.cwd);
      await writeConfig(ctx.env, { dir, format: saved?.format ?? "json" });
      ctx.stdout.success(`Notes folder set to ${dir}`);
    }
    return 0;
  },
};
