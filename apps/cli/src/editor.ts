import { spawn, type StdioOptions } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Env } from "./context.js";
import { QuillError } from "./errors.js";
import { type Note, type NoteChanges, normaliseTags } from "./note.js";
import type { Notes, OpenNote } from "./store/notes.js";

/**
 * The editor round-trip: the note goes into a temp Markdown file with a small
 * front-matter block (title, tags), the user's editor opens it, and the file is
 * parsed back. Used by `quill edit` and by the TUI's `e` key, which passes
 * `suspend`/`resume` to hand the terminal over while the editor runs.
 */
export interface EditorOptions {
  /** The user's environment: picks the editor and is passed to it. */
  env: Env;
  /** Runs just before the editor takes over the terminal (the TUI unmounts / leaves raw mode here). */
  suspend?: () => void | Promise<void>;
  /** Runs after the editor exits, whatever happened (the TUI redraws here). */
  resume?: () => void | Promise<void>;
  /** The editor's stdio. Defaults to inheriting the terminal. */
  stdio?: StdioOptions;
  /** Defaults to the current platform; only decides the fallback editor and quoting. */
  platform?: NodeJS.Platform;
}

export interface EditResult {
  note: Note;
  /** False when the file came back unchanged: nothing was saved and `updatedAt` is untouched. */
  changed: boolean;
  /** What another program did to the note meanwhile. If anything, `note` is a new one with the edited text. */
  conflict?: "changed" | "deleted";
}

/**
 * Opens `note` in the editor and saves the result through `store`, but only if
 * something changed. Throws a QuillError (note untouched) when the editor fails,
 * the front-matter can't be read or the save fails. The temp file is removed,
 * unless it has changes that couldn't be saved: then the error says where it is.
 */
export async function editAndSave(store: Notes, note: OpenNote, options: EditorOptions): Promise<EditResult> {
  return editInEditor(note, options, (changes) => {
    if (!changes) return { note, changed: false };
    const saved = store.update(note.id, note.revision, changes);
    if (!saved) return { note: store.create(changes), changed: true, conflict: "deleted" };
    return { note: saved.note, changed: true, ...(saved.conflict ? { conflict: "changed" } : {}) };
  });
}

/** Opens `note` in the editor and gives `save` the new fields, or undefined when nothing changed. */
async function editInEditor<T>(note: Note, options: EditorOptions, save: (changes?: NoteChanges) => T): Promise<T> {
  const platform = options.platform ?? process.platform;
  const original = toEditorText(note);
  const dir = await mkdtemp(join(options.env.TMPDIR || tmpdir(), "quill-"));
  const file = join(dir, `${note.id}.md`);
  let keep = false;
  try {
    await writeFile(file, original, "utf8");

    const editor = pickEditor(options.env, platform);
    await options.suspend?.();
    let exit: Exit;
    try {
      exit = await runEditor(editor.command, file, options, platform);
    } finally {
      await options.resume?.();
    }
    checkExit(exit, editor);

    const text = await readFile(file, "utf8");
    if (text === original) return save();
    const changes = parseEditorText(text);
    const same =
      changes.title === note.title &&
      changes.body === note.body &&
      normaliseTags(changes.tags).join("\n") === note.tags.join("\n");
    return save(same ? undefined : changes);
  } catch (error) {
    keep = await hasChanges(file, original);
    throw keep ? withFile(error, file) : error;
  } finally {
    if (!keep) await rm(dir, { recursive: true, force: true });
  }
}

/** Whether the editor wrote something worth keeping. */
const hasChanges = (file: string, original: string) =>
  readFile(file, "utf8").then((text) => text !== original && text.trim() !== "", () => false);

/** `error`, also saying where the text that wasn't saved is. */
function withFile(error: unknown, file: string): QuillError {
  const known = error instanceof QuillError;
  const message = known ? error.message : `Something went wrong: ${error instanceof Error ? error.message : String(error)}`;
  const wrapped = new QuillError(message, `${known ? error.hint : "The note is as it was."} Your text is in ${file}.`, known ? error.details : []);
  if (error instanceof Error && error.stack) wrapped.stack = error.stack;
  return wrapped;
}

interface Editor {
  command: string;
  /** Where the command came from, for error hints. */
  source: "VISUAL" | "EDITOR" | "default";
}

/** `$VISUAL` → `$EDITOR` → `vi` (`notepad` on Windows). */
export function pickEditor(env: Env, platform: NodeJS.Platform): Editor {
  if (env.VISUAL?.trim()) return { command: env.VISUAL.trim(), source: "VISUAL" };
  if (env.EDITOR?.trim()) return { command: env.EDITOR.trim(), source: "EDITOR" };
  return { command: platform === "win32" ? "notepad" : "vi", source: "default" };
}

type Exit = { code: number | null; signal: NodeJS.Signals | null };

/** Runs `command <file>` through the shell, so editor commands with flags (`code --wait`) work. */
function runEditor(command: string, file: string, options: EditorOptions, platform: NodeJS.Platform): Promise<Exit> {
  const quoted = platform === "win32" ? `"${file}"` : `'${file.replaceAll("'", `'\\''`)}'`;
  return new Promise((resolve, reject) => {
    const child = spawn(`${command} ${quoted}`, {
      shell: true,
      stdio: options.stdio ?? "inherit",
      env: options.env,
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => resolve({ code, signal }));
  });
}

const NOTHING_SAVED = "Nothing was saved; the note is as it was.";

function checkExit({ code, signal }: Exit, editor: Editor): void {
  if (code === 0) return;
  const named = editor.source === "default" ? `the default editor (${editor.command})` : `$${editor.source} (${editor.command})`;
  if (code === 127) {
    throw new QuillError(
      `Couldn't start ${named}.`,
      `${NOTHING_SAVED} Set EDITOR to an editor on your PATH, e.g. export EDITOR=nano.`,
    );
  }
  const how = signal ? `was stopped (${signal})` : `exited with code ${code}`;
  throw new QuillError(`The editor ${how}.`, `${NOTHING_SAVED} Check that ${named} opens a file and exits cleanly.`);
}

const FENCE = "---";

/** The temp file's text: front-matter with the title and tags, a blank line, then the body. */
export function toEditorText(note: Pick<Note, "title" | "body" | "tags">): string {
  const body = note.body ? `\n${note.body}\n` : "\n";
  return `${FENCE}\ntitle: ${note.title}\ntags: ${note.tags.join(", ")}\n${FENCE}\n${body}`;
}

/** Reads the temp file back. Throws a QuillError when the front-matter is missing or malformed. */
export function parseEditorText(text: string): NoteChanges {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const close = lines.indexOf(FENCE, 1);
  if (lines[0]?.trim() !== FENCE || close === -1) {
    throw malformed("The note's front-matter is missing.", "Keep the --- lines with title: and tags: between them at the top.");
  }

  const fields = new Map<string, string>();
  for (const line of lines.slice(1, close)) {
    if (!line.trim()) continue;
    const colon = line.indexOf(":");
    const key = colon === -1 ? "" : line.slice(0, colon).trim().toLowerCase();
    if (key !== "title" && key !== "tags") {
      throw malformed(`The front-matter line "${line.trim()}" isn't title: or tags:.`, "Only title: and tags: go between the --- lines.");
    }
    fields.set(key, line.slice(colon + 1).trim());
  }

  const title = fields.get("title") ?? "";
  if (!title) throw malformed("The note's title is empty.", "Give it a title: line between the --- lines.");

  const body = lines
    .slice(close + 1)
    .join("\n")
    .replace(/^(?:[ \t]*\n)+/, "")
    .trimEnd();
  return { title, body, tags: normaliseTags([fields.get("tags") ?? ""]) };
}

function malformed(message: string, fix: string): QuillError {
  return new QuillError(message, `${NOTHING_SAVED} ${fix}`);
}
