import type { Context } from "../context.js";

export interface Example {
  command: string;
  description: string;
}

export interface Option {
  flags: string;
  description: string;
}

/** One `quill <name>` subcommand. `run.ts` owns dispatch, help and errors. */
export interface Command {
  name: string;
  /** What goes after `quill`, e.g. `new <text>`. */
  usage: string;
  summary: string;
  options?: Option[];
  examples: Example[];
  /** `args` is everything after the command name, with global flags removed. Returns an exit code. */
  run(ctx: Context, args: string[]): Promise<number>;
}
