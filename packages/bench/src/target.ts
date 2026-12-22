import { dirname, resolve } from "node:path";
import type { Format } from "./collection.ts";

/**
 * A program to measure. In `command`, `prepare`, `installed`, `env` and `files`, `{here}` is the target file's
 * folder, `{home}` a new empty home folder, and `{notes}` the folder with the generated notes.
 */
export interface Target {
  name: string;
  /** How the generated notes are written into `{notes}`. */
  collection: Format;
  /** Run once per collection before measuring, e.g. to import the notes into the program's own database. */
  prepare?: string[];
  command: string[];
  env: Record<string, string>;
  /** Files to write under `{home}` first, by relative path. */
  files: Record<string, string>;
  /** Files and folders a user installs, for the program size. */
  installed: string[];
  keys: {
    down: string;
    up: string;
    first: string;
    last: string;
    quit: string;
    search: {
      open: string;
      /** Text on screen only while typing a query. */
      shows: string;
      /** What the screen shows straight before the query, e.g. "/ ". */
      prompt: string;
      close: string;
    };
    /** Opens the selected note for editing inside the program. Leave out when the program can't. */
    edit?: { open: string; /** Text on screen only while editing. */ shows: string; close: string };
    /** Typing goes into the opened note, or with `open`, into whatever that key opens (the 0.2 title field). */
    typing: { open?: string; /** Text on screen only while that is open. */ shows?: string; /** Makes room before typing, e.g. an empty first line. */ start?: string; nextLine?: string; close?: string };
  };
}

export async function readTarget(path: string): Promise<Target> {
  const target = (await Bun.file(path).json()) as Target;
  return fill(target, { here: dirname(resolve(path)) });
}

/** `value` with `{name}` placeholders replaced in every string inside it. */
export function fill<T>(value: T, names: Record<string, string>): T {
  if (typeof value === "string") {
    return value.replace(/\{(\w+)\}/g, (all, name: string) => names[name] ?? all) as T;
  }
  if (Array.isArray(value)) return value.map((item) => fill(item, names)) as T;
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, names)])) as T;
  }
  return value;
}
