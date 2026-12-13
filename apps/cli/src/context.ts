import type { Readable } from "node:stream";
import { QuillError } from "./errors.js";
import { jsonStore } from "./store/json.js";
import type { Store } from "./store/store.js";
import type { Output } from "./ui/format.js";

export type Env = Record<string, string | undefined>;

/** Everything a command needs, built once per `run()`. Commands never touch `process`. */
export interface Context {
  env: Env;
  stdin: Readable;
  stdout: Output;
  stderr: Output;
  isTTY: boolean;
  /** Opens the notes store, or fails with a two-line error when there's no notes folder. */
  store(): Store;
}

/** For now the notes folder comes only from NOTE_DIR; config arrives in a later ticket. */
export function openStore(env: Env): Store {
  const dir = env.NOTE_DIR;
  if (!dir) {
    throw new QuillError(
      "No notes folder is set.",
      'Set NOTE_DIR to the folder for your notes, e.g. NOTE_DIR=~/Notes quill new "Buy milk"',
    );
  }
  return jsonStore(dir);
}
