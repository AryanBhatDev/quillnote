import { existsSync } from "node:fs";
import { join } from "node:path";
import { configPath, expandPath, FORMATS, type Format, prepareFolder, readConfig, SQLITE_FILE, writeConfig } from "../config.js";
import { QuillError, UsageError } from "../errors.js";
import { jsonStore } from "../store/json.js";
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
    { flags: "--format json|sqlite", description: "Store notes as JSON or SQLite (before you have notes)" },
    { flags: "--json", description: "Print the settings as JSON" },
  ],
  examples: [
    { command: "quill config --dir ~/Notes", description: "Keep notes in ~/Notes" },
    { command: "quill config", description: "Show where notes live" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("config", args, (y) =>
      y
        .option("dir", { type: "string" })
        .option("format", { type: "string" })
        .option("json", { type: "boolean" }),
    );
    const saved = await readConfig(ctx.env);
    const format = parsed.format;
    if (format !== undefined && !isFormat(format)) {
      throw new UsageError(`Unknown format "${format}".`, "Use --format json or --format sqlite.");
    }
    if (parsed.dir === undefined && format === undefined) {
      show(ctx, saved, Boolean(parsed.json));
      return 0;
    }

    const dir = parsed.dir === undefined ? saved?.dir : expandPath(parsed.dir, ctx.env, ctx.cwd);
    if (dir === undefined) {
      throw new QuillError("No notes folder is set up yet.", `Run quill config --dir ~/Notes --format ${format} to set both.`);
    }
    if (parsed.dir !== undefined) await prepareFolder(dir);
    const current = saved?.format ?? "json";
    if (format !== undefined && format !== current && (await hasNotes(dir, current))) {
      throw new QuillError(`${dir} already has notes in ${current}.`, `Run quill migrate --to ${format} to convert them.`);
    }

    await writeConfig(ctx.env, { dir, format: format ?? current });
    if (parsed.dir !== undefined) ctx.stdout.success(`Notes folder set to ${dir}`);
    if (format !== undefined) {
      ctx.stdout.success(format === current && saved ? `Format is already ${format}` : `Format set to ${format}`);
    }
    return 0;
  },
};

const isFormat = (value: string): value is Format => (FORMATS as readonly string[]).includes(value);

/** Whether `dir` already holds notes in `format`, so switching would hide them. */
async function hasNotes(dir: string, format: Format): Promise<boolean> {
  if (format === "json") return (await jsonStore(dir).list()).length > 0;
  return existsSync(join(dir, SQLITE_FILE));
}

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
