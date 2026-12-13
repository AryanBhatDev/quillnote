import { configPath, expandPath, type Format, prepareFolder, readConfig, writeConfig } from "../config.js";
import type { Context } from "../context.js";
import { displayWidth, padEnd } from "../ui/format.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";

export const configCommand: Command = {
  name: "config",
  usage: "config",
  summary: "Show or change where notes live and in what format",
  options: [
    { flags: "--dir <path>", description: "Keep notes in this folder (created if missing)" },
    { flags: "--json", description: "Print the settings as JSON" },
  ],
  examples: [
    { command: "quill config --dir ~/Notes", description: "Keep notes in ~/Notes" },
    { command: "quill config", description: "Show where notes live" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("config", args, (y) =>
      y.option("dir", { type: "string" }).option("json", { type: "boolean" }),
    );
    const saved = await readConfig(ctx.env);
    if (parsed.dir !== undefined) {
      const dir = expandPath(parsed.dir, ctx.env, ctx.cwd);
      await prepareFolder(dir);
      await writeConfig(ctx.env, { dir, format: saved?.format ?? "json" });
      ctx.stdout.success(`Notes folder set to ${dir}`);
      return 0;
    }
    show(ctx, saved, Boolean(parsed.json));
    return 0;
  },
};

function show(ctx: Context, saved: { dir: string; format: Format } | undefined, json: boolean): void {
  const path = configPath(ctx.env);
  const fromEnv = ctx.env.NOTE_DIR ? expandPath(ctx.env.NOTE_DIR, ctx.env, ctx.cwd) : undefined;
  const dir = fromEnv ?? saved?.dir;
  const format = saved?.format ?? "json";

  if (json) {
    const source = fromEnv ? "env" : saved ? "config" : null;
    ctx.stdout.raw(`${JSON.stringify({ dir: dir ?? null, format, source, configPath: path }, null, 2)}\n`);
    return;
  }

  const { line, style } = ctx.stdout;
  const rows: Array<[string, string]> = [
    ["Folder", dir === undefined ? "not set" : fromEnv ? `${dir} ${style.dim("(from NOTE_DIR)")}` : dir],
    ["Format", format],
    ["Config", saved ? path : `${path} ${style.dim("(not created yet)")}`],
  ];
  const width = Math.max(...rows.map(([label]) => displayWidth(label)));
  for (const [label, value] of rows) line(`${style.dim(padEnd(label, width))}  ${value}`);
  if (dir === undefined) {
    line();
    line("Pick a folder with quill config --dir ~/Notes.");
  }
}
