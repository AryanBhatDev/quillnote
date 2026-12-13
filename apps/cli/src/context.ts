import type { Readable } from "node:stream";
import { resolveConfig } from "./config.js";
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
  /** The folder quill was run in; relative paths given by the user resolve against it. */
  cwd: string;
  /** Opens the notes store, or fails with a two-line error when there's no notes folder. */
  store(): Store;
}

/**
 * Opens the notes store for this run. The folder and format are resolved
 * (NOTE_DIR → config file → setup) on the first store call, so commands that
 * never touch notes never need a config.
 */
export function openStore(env: Env, cwd: string): Store {
  return lazyStore(async () => {
    const { dir, format } = await resolveConfig(env, cwd);
    if (format === "sqlite") {
      throw new QuillError(
        "SQLite storage isn't available in this version yet.",
        "Switch back with quill config --format json.",
      );
    }
    return jsonStore(dir);
  });
}

/** A Store whose methods wait for `open()` (run once) and then delegate to it. */
function lazyStore(open: () => Promise<Store>): Store {
  let store: Promise<Store> | undefined;
  return new Proxy({} as Store, {
    get(_, key) {
      // Not a thenable: `await ctx.store()` must give back the store itself.
      if (key === "then") return undefined;
      return async (...args: unknown[]) => {
        const target = await (store ??= open());
        const method = target[key as keyof Store] as (...a: unknown[]) => unknown;
        return method.apply(target, args);
      };
    },
  });
}
