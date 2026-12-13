import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { quill, type QuillOptions, type Result, tempDir } from "./helpers.js";

/**
 * A storage format the scenario table can run against. Each format says how to
 * point quill at a notes folder in that format, and how to put fixture notes
 * straight into it (so scenarios can start from known ids and timestamps).
 */
export interface Format {
  name: string;
  /** Environment that makes quill use `dir` in this format. */
  env(dir: string): Record<string, string>;
  /**
   * Optional: prepares the scenario's HOME before any command runs, e.g. writes
   * a config file choosing this format (the format can't come from the env).
   */
  setup?(home: string, dir: string): Promise<void>;
  /** Writes `notes` into the store in `dir` as they are, ids and timestamps included. */
  seed(dir: string, notes: Note[]): Promise<void>;
}

type Quill = (argv: string[], options?: Omit<QuillOptions, "env">) => Promise<Result>;

/**
 * One row of the table: start from `notes`, run `quill ...argv`, check the exit
 * code and output. `then` runs follow-up commands (e.g. `list --json`) to check
 * what's in the store afterwards, without knowing how it's stored.
 */
export interface Scenario {
  name: string;
  notes?: Note[];
  argv: string[];
  stdin?: string;
  isTTY?: boolean;
  env?: Record<string, string>;
  code: number;
  stdout?: string | RegExp;
  stderr?: string | RegExp;
  then?: (result: Result, quill: Quill) => Promise<void> | void;
}

/** A fixture note, with keys in the documented `--json` order. */
export const note = (fields: Partial<Note> & Pick<Note, "id" | "title">): Note => ({
  id: fields.id,
  title: fields.title,
  body: fields.body ?? "",
  tags: fields.tags ?? [],
  createdAt: fields.createdAt ?? "2026-01-01T09:00:00.000Z",
  updatedAt: fields.updatedAt ?? "2026-01-01T09:00:00.000Z",
});

/** Runs every scenario against `format`. Call once per storage format. */
export function runScenarios(format: Format, scenarios: readonly Scenario[]): void {
  describe(`commands on ${format.name}`, () => {
    for (const scenario of scenarios) {
      it(scenario.name, async () => {
        const dir = await tempDir();
        // One HOME per scenario, shared by its commands, so a config written in setup is seen by all of them.
        const home = await tempDir();
        await format.setup?.(home, dir);
        if (scenario.notes) await format.seed(dir, scenario.notes);
        const env = { ...format.env(dir), ...scenario.env };
        const run: Quill = (argv, options = {}) => quill(argv, { ...options, env, home });

        const result = await run(scenario.argv, {
          ...(scenario.stdin === undefined ? {} : { stdin: scenario.stdin }),
          ...(scenario.isTTY === undefined ? {} : { isTTY: scenario.isTTY }),
        });

        if (scenario.stdout !== undefined) match(result.stdout, scenario.stdout);
        if (scenario.stderr !== undefined) match(result.stderr, scenario.stderr);
        expect(result.code, result.stderr).toBe(scenario.code);
        await scenario.then?.(result, run);
      });
    }
  });
}

function match(actual: string, expected: string | RegExp) {
  if (typeof expected === "string") expect(actual).toBe(expected);
  else expect(actual).toMatch(expected);
}

/** Notes in the store, newest edit first, read back through `quill list --json`. */
export async function stored(run: Quill): Promise<Note[]> {
  const result = await run(["list", "--json"]);
  expect(result.code, result.stderr).toBe(0);
  return JSON.parse(result.stdout) as Note[];
}
