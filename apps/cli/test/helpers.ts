import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach } from "vitest";
import type { Note } from "../src/note.js";
import { run } from "../src/run.js";
import { openNotes } from "../src/store/notes.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A fresh, empty temp folder, removed after the test. */
export async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "quill-test-"));
  tempDirs.push(dir);
  return dir;
}

/** Puts `notes` in the folder as they are, ids and timestamps included. */
export function seed(dir: string, notes: readonly Note[]): void {
  const store = openNotes(dir);
  store.import(notes);
  store.close();
}

/** Notes from `--json` with only the keys 0.2 had, to compare with notes from then. */
export const with02Keys = (notes: readonly Note[]): Note[] =>
  notes.map(({ id, title, body, tags, createdAt, updatedAt }) => ({ id, title, body, tags, createdAt, updatedAt }));

export interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

export interface QuillOptions {
  env?: Record<string, string | undefined>;
  isTTY?: boolean;
  stdin?: string;
  /** Reuse a HOME across runs (e.g. to read config written by an earlier run). Defaults to a fresh temp folder. */
  home?: string;
  /** The folder quill runs in. Defaults to HOME. */
  cwd?: string;
}

/**
 * Runs the CLI the way a user would, through `run()`, with in-memory streams.
 * HOME and XDG_CONFIG_HOME point at a fresh temp folder; colour is off unless
 * the test opts in with `isTTY: true` and no NO_COLOR.
 */
export async function quill(args: string[], options: QuillOptions = {}): Promise<Result> {
  const home = options.home ?? (await tempDir());
  const stdin = new PassThrough();
  stdin.end(options.stdin ?? "");
  const stdout = collect();
  const stderr = collect();
  const code = await run({
    argv: args,
    env: { HOME: home, XDG_CONFIG_HOME: join(home, ".config"), TMPDIR: home, ...options.env },
    stdin,
    stdout: stdout.stream,
    stderr: stderr.stream,
    isTTY: options.isTTY ?? false,
    cwd: options.cwd ?? home,
  });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
}

/** A writable stream that remembers everything written to it. */
export function collect() {
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on("data", (chunk: Buffer) => chunks.push(chunk));
  return { stream, text: () => Buffer.concat(chunks).toString("utf8") };
}
