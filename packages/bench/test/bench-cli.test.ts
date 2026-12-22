import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "quill-bench-test-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const cli = (...args: string[]) => Bun.spawnSync([process.execPath, join(import.meta.dir, "../src/bench-cli.ts"), ...args], { cwd: dir });

describe("bench", () => {
  it("measures the program in a target file and writes a report judged against the limits", async () => {
    await mkdir(join(dir, "app/files"), { recursive: true });
    await writeFile(join(dir, "app/app.ts"), await readFile(join(import.meta.dir, "fixtures/fake-app.ts")));
    await writeFile(join(dir, "app/files/a"), Buffer.alloc(600_000));
    await writeFile(join(dir, "app/files/b"), Buffer.alloc(400_000));
    await writeFile(
      join(dir, "app/fake.json"),
      JSON.stringify({
        name: "fake",
        collection: "json",
        command: [process.execPath, "{here}/app.ts"],
        env: { NOTE_DIR: "{notes}", KEY_DELAY: "15" },
        files: {},
        installed: ["{here}/files"],
        keys: {
          down: "j", up: "k", first: "g", last: "G", quit: "q",
          search: { open: "/", shows: "/", prompt: "/ ", close: "\x1b" },
          edit: { open: "\r", shows: "EDITING", close: "\x1b" },
          typing: { nextLine: "\r" },
        },
      }),
    );

    const run = cli("--target", "app/fake.json", "--count", "500", "--quick", "--out", "results", "--label", "a test");

    expect(run.stderr.toString()).toBe("");
    expect(run.exitCode).toBe(0);
    const saved = JSON.parse(await readFile(join(dir, "results/results.json"), "utf8"));
    expect(saved.label).toBe("a test");
    expect(saved.machine.cores).toBeGreaterThan(0);
    expect(saved.runs[0].size.bytes).toBe(1_000_000);
    expect(saved.runs[0].size.gzipped).toBeLessThan(10_000);
    const report = await readFile(join(dir, "results/report.md"), "utf8");
    // 15 ms for every key breaks the limits for moving, searching and opening; the size has no limit.
    expect(report).toMatch(/\| fake \| 500 \| move \|.*\| over \|/);
    expect(report).toMatch(/\| fake \| 500 \| search \|.*\| over \|/);
    expect(report).toContain("1.0 MB");
    expect(report).toContain("a test");
  }, 90_000);

  it("refuses to start on a busy machine, and says how to override that", () => {
    const run = cli("--target", "app/fake.json", "--count", "500", "--max-load", "0");
    expect(run.exitCode).toBe(3);
    expect(run.stderr.toString()).toMatch(/busy.*--busy-ok/s);
  });

  it("marks results provisional when the refusal was overridden", () => {
    const run = cli("--target", "app/fake.json", "--count", "500", "--max-load", "0", "--busy-ok", "--quick", "--out", "busy");
    expect(run.exitCode).toBe(0);
    expect(run.stdout.toString()).toContain("**Provisional:**");
  }, 90_000);

  it("explains a missing target", () => {
    const run = cli("--count", "500");
    expect(run.exitCode).toBe(2);
    expect(run.stderr.toString()).toContain("--target");
  }, 90_000);
});
