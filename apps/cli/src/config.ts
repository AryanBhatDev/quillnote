import { randomBytes } from "node:crypto";
import { access, constants, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import type { Env } from "./context.js";
import { QuillError } from "./errors.js";

export const FORMATS = ["json", "sqlite"] as const;
export type Format = (typeof FORMATS)[number];
/** The SQLite notes file's name (the adapter arrives in a later ticket). */
export const SQLITE_FILE = "notes.db";

/** What the config file stores. */
export interface Config {
  dir: string;
  format: Format;
}

/** `$XDG_CONFIG_HOME/note/config.json`, defaulting to `~/.config/note/config.json`. */
export function configPath(env: Env): string {
  const base = env.XDG_CONFIG_HOME || join(env.HOME ?? "", ".config");
  return join(base, "note", "config.json");
}

/** Expands a leading `~` against HOME and makes the path absolute against `cwd`. */
export function expandPath(path: string, env: Env, cwd: string): string {
  const home = env.HOME ?? "";
  if (path === "~") return home;
  if (path.startsWith("~/")) return resolve(home, path.slice(2));
  return resolve(cwd, path);
}

/** The saved config, or undefined when there's no file yet. A file quill can't use is a two-line error naming it. */
export async function readConfig(env: Env): Promise<Config | undefined> {
  const path = configPath(env);
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  const fix = `Fix it by hand, or delete it and run quill config --dir <folder>.`;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new QuillError(`${path} isn't valid JSON.`, fix);
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new QuillError(`${path} should hold a JSON object with "dir" and "format".`, fix);
  }
  const { dir, format = "json" } = data as Record<string, unknown>;
  if (typeof dir !== "string" || dir.trim() === "") {
    throw new QuillError(`${path} has no notes folder ("dir").`, fix);
  }
  if (!FORMATS.includes(format as Format)) {
    throw new QuillError(
      `${path} has an unknown format ${JSON.stringify(format)}.`,
      `Set "format" to "json" or "sqlite", or run quill config --format json.`,
    );
  }
  const home = env.HOME ?? "";
  const expanded = dir === "~" ? home : dir.startsWith("~/") ? join(home, dir.slice(2)) : dir;
  if (!isAbsolute(expanded)) {
    throw new QuillError(`${path} has a relative notes folder "${dir}".`, "Use a full path, e.g. ~/Notes or /home/you/Notes.");
  }
  return { dir: expanded, format: format as Format };
}

/** Writes the config atomically (temp file + rename), creating its folder. */
export async function writeConfig(env: Env, config: Config): Promise<void> {
  const path = configPath(env);
  await mkdir(join(path, ".."), { recursive: true });
  const temp = `${path}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(temp, `${JSON.stringify({ dir: config.dir, format: config.format }, null, 2)}\n`, "utf8");
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/** Where this run's notes live, and why. */
export interface Resolved extends Config {
  /** `env` when NOTE_DIR set the folder for this run, `config` when it came from the config file. */
  source: "env" | "config";
}

/**
 * Resolution order: NOTE_DIR → config file → `setup` (the first-run wizard,
 * passed only when stdin and stdout are a terminal). With no setup, no folder
 * is a two-line error naming both fixes, so scripts never wait for input.
 */
export async function resolveConfig(env: Env, cwd: string, setup?: () => Promise<Config>): Promise<Resolved> {
  const saved = await readConfig(env);
  if (env.NOTE_DIR) {
    return { dir: expandPath(env.NOTE_DIR, env, cwd), format: saved?.format ?? "json", source: "env" };
  }
  if (saved) return { ...saved, source: "config" };
  if (setup) return { ...(await setup()), source: "config" };
  throw notSetUp();
}

export function notSetUp(): QuillError {
  return new QuillError(
    "No notes folder is set up yet.",
    "Run quill config --dir ~/Notes to pick one, or set NOTE_DIR=~/Notes for one run.",
  );
}

/** Errors that mean "you can't write here". */
export const isPermissionError = (error: unknown): boolean =>
  ["EACCES", "EPERM", "EROFS"].includes((error as NodeJS.ErrnoException).code ?? "");

/** Creates the notes folder if it's missing and checks quill can write to it. */
export async function prepareFolder(dir: string): Promise<void> {
  const cantWrite = () => new QuillError(`Can't write to ${dir}.`, "Pick a folder you can write to, or fix its permissions.");
  const notAFolder = () => new QuillError(`${dir} is a file, not a folder.`, "Pick a folder for your notes instead.");
  try {
    await mkdir(dir, { recursive: true });
  } catch (error) {
    if (isPermissionError(error)) throw cantWrite();
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EEXIST" || code === "ENOTDIR") throw notAFolder();
    throw error;
  }
  if (!(await stat(dir)).isDirectory()) throw notAFolder();
  try {
    await access(dir, constants.W_OK);
  } catch {
    throw cantWrite();
  }
}
