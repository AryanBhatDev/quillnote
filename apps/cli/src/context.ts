import type { Readable } from "node:stream";
import type { Notes } from "./store/notes.js";
import type { Output } from "./ui/format.js";
import type { Ui } from "./ui/kit/index.js";

export type Env = Record<string, string | undefined>;

/** Everything a command needs, built once per `run()`. Commands never touch `process`. */
export interface Context {
  env: Env;
  stdin: Readable;
  stdout: Output;
  stderr: Output;
  isTTY: boolean;
  /** stdin and stdout are both a terminal, so quill can ask questions through `ui`. */
  interactive: boolean;
  /** Draws kit screens (see ui/kit). Only use it when `interactive`. */
  ui: Ui;
  /** The folder quill was run in; relative paths given by the user resolve against it. */
  cwd: string;
  /**
   * The notes in this run's folder, which is resolved on the first call (NOTE_DIR →
   * config file → first-run setup on a terminal). No folder is a two-line error.
   * Commands that never touch notes never need one. `run()` closes it.
   */
  store(): Promise<Notes>;
}
