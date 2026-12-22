import { configPath, expandPath, FORMATS, type Format, prepareFolder, readConfig, writeConfig } from "../config.js";
import { QuillError, UsageError } from "../errors.js";
import { formatIn } from "../store/open.js";
import type { Context } from "../context.js";
import { displayWidth, padEnd } from "../ui/format.js";
import type { Command } from "./command.js";
import { checkNotes, noJson } from "./formats.js";
import { parseArgs } from "./parse.js";

export const configCommand: Command = {
  name: "config",
  usage: "config",
  summary: "Show or change where notes live",
  options: [
    { flags: "--dir <path>", description: "Keep notes in this folder (created if missing)" },
    { flags: "--format sqlite", description: "Accepted for older scripts; notes are always kept in SQLite" },
    { flags: "--json", description: "Print the settings as JSON" },
  ],
  examples: [
    { command: "quill config --dir ~/Notes", description: "Keep notes in ~/Notes" },
    { command: "quill config", description: "Show where notes live" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("config", args, (y) =>
      y
        .option("dir", { type: "string", requiresArg: true })
        .option("format", { type: "string", requiresArg: true })
        .option("json", { type: "boolean" }),
    );
    const saved = await readConfig(ctx.env);
    const format = parsed.format;
    if (format !== undefined && !isFormat(format)) {
      throw new UsageError(`Unknown format "${format}".`, "Notes are always kept in SQLite, so you can leave --format out.");
    }
    if (parsed.dir === undefined && format === undefined) {
      show(ctx, saved, Boolean(parsed.json));
      return 0;
    }

    const dir = parsed.dir === undefined ? saved?.dir : expandPath(parsed.dir, ctx.env, ctx.cwd);
    if (dir === undefined) {
      throw new QuillError("No notes folder is set up yet.", "Run quill config --dir ~/Notes to pick one.");
    }
    if (parsed.dir !== undefined && format !== "json") await prepareFolder(dir);
    if (format !== undefined) checkNotes(dir);
    if (format === "json") throw noJson();

    const now = formatIn(dir, saved?.format);
    await writeConfig(ctx.env, { dir, format: now });
    if (parsed.dir !== undefined) ctx.stdout.success(`Notes folder set to ${dir}`);
    if (format !== undefined) ctx.stdout.success(saved?.format === now ? `Format is already ${now}` : `Format set to ${now}`);
    return 0;
  },
};

const isFormat = (value: string): value is Format => (FORMATS as readonly string[]).includes(value);

function show(ctx: Context, saved: { dir: string; format: Format } | undefined, json: boolean): void {
  const path = configPath(ctx.env);
  const fromEnv = ctx.env.NOTE_DIR ? expandPath(ctx.env.NOTE_DIR, ctx.env, ctx.cwd) : undefined;
  const dir = fromEnv ?? saved?.dir;
  const format = dir === undefined ? "sqlite" : formatIn(dir, saved?.format);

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
