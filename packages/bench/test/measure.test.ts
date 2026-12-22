import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { measure } from "../src/measure.ts";
import type { Target } from "../src/target.ts";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "quill-bench-test-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const fake = (env: Record<string, string>): Target => ({
  name: "fake",
  collection: "json",
  command: [process.execPath, join(import.meta.dir, "fixtures/fake-app.ts")],
  env: { NOTE_DIR: "{notes}", ...env },
  files: {},
  installed: [join(import.meta.dir, "fixtures/fake-app.ts")],
  keys: {
    down: "j",
    up: "k",
    first: "g",
    last: "G",
    quit: "q",
    search: { open: "/", shows: "/", prompt: "/ ", close: "\x1b" },
    edit: { open: "\r", shows: "EDITING", close: "\x1b" },
    typing: { nextLine: "\r" },
  },
});
const quick = { count: 500, launches: 2, moves: 5, opens: 2, typed: 6 };

describe("measure", () => {
  it("reports every metric, no lower than the program's real delays", async () => {
    const result = await measure(fake({ START_DELAY: "150", KEY_DELAY: "20" }), { ...quick, work: dir });

    expect(result.startup.ms.n).toBe(2);
    expect(result.startup.ms.median).toBeGreaterThan(150);
    for (const name of ["move", "jump to a 100 KB note", "open to edit", "open a 100 KB note to edit", "type", "type in a 100 KB note", "search"]) {
      const scenario = result.scenarios.find((s) => s.name === name);
      expect(scenario, name).toBeDefined();
      expect(scenario!.ms.median, name).toBeGreaterThan(19);
      // Generous: the point is that the delay is measured, not the harness's own waiting.
      expect(scenario!.ms.median, name).toBeLessThan(200);
    }
    expect(result.memory.ready.rss).toBeGreaterThan(5_000_000);
    expect(result.memory.peakRss).toBeGreaterThanOrEqual(result.memory.ready.rss);
    expect(result.load.before).toHaveLength(3);
  }, 60_000);

  it("fails, showing the screen, when the expected change never appears", async () => {
    const stuck = measure(fake({ STUCK: "1" }), { ...quick, work: dir, timeout: 5_000 });
    await expect(stuck).rejects.toThrow(/first key after startup.*Ref-00000/s);
  }, 60_000);
});
