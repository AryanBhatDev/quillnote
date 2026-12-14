import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { quill, tempDir } from "./helpers.js";

describe("errors", () => {
  it("fails with a two-line error naming both fixes, without waiting for input, when nothing is set up", async () => {
    const result = await quill(["list"]);

    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      "  ✗ No notes folder is set up yet.\n" +
        "    Run quill config --dir ~/Notes to pick one, or set NOTE_DIR=~/Notes for one run.\n",
    );
  });

  it("exits 2 with a usage error when quill new gets no text", async () => {
    const dir = await tempDir();

    const result = await quill(["new"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(2);
    expect(result.stderr.split("\n").filter(Boolean)).toHaveLength(2);
    expect(result.stderr).toContain("✗ A note needs some text.");
  });

  it("exits 2 on an unknown flag", async () => {
    const dir = await tempDir();

    const result = await quill(["list", "--colour"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(2);
    expect(result.stderr).toBe("  ✗ Unknown option --colour.\n    Run quill list --help to see how to use it.\n");
  });

  it("names every unknown flag as it was typed", async () => {
    const dir = await tempDir();

    const result = await quill(["list", "--colour", "-x"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("✗ Unknown options --colour, -x.");
  });

  it.each([
    [["list", "--tag"], "--tag", "list"],
    [["new", "Milk", "-t"], "-t", "new"],
    [["migrate", "--to"], "--to", "migrate"],
    [["config", "--dir"], "--dir", "config"],
  ])("exits 2 when %j leaves a flag without its value", async (argv, flag, command) => {
    const dir = await tempDir();

    const result = await quill(argv, { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(2);
    expect(result.stderr).toBe(`  ✗ ${flag} needs a value.\n    Run quill ${command} --help to see how to use it.\n`);
  });

  it("suggests the closest command for a typo", async () => {
    const result = await quill(["lst"]);

    expect(result.code).toBe(2);
    expect(result.stderr).toBe(
      '  ✗ Unknown command "lst".\n    Did you mean quill list? Run quill --help to see all commands.\n',
    );
  });

  it("lists all commands when nothing is close to the typo", async () => {
    const result = await quill(["zzzzzzzz"]);

    expect(result.code).toBe(2);
    expect(result.stderr).toBe('  ✗ Unknown command "zzzzzzzz".\n    Run quill --help to see all commands.\n');
  });

  it("names the notes file when it isn't valid JSON", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "notes.json"), "{ not json");

    const result = await quill(["list"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ ${join(dir, "notes.json")} isn't valid JSON.\n` +
        "    Fix the file by hand or restore it from a backup, then run the command again.\n",
    );
  });

  it("refuses a notes.json from a newer quill instead of rewriting it, and leaves it untouched", async () => {
    const dir = await tempDir();
    const file = join(dir, "notes.json");
    const newer = JSON.stringify({ version: 2, notes: [], folders: ["work"] });
    await writeFile(file, newer);

    const result = await quill(["new", "Milk"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ ${file} was written by a newer version of quill.\n    Update quill with npm install -g quillnote.\n`,
    );
    expect(await readFile(file, "utf8")).toBe(newer);
  });

  it("names the notes file when it's JSON but not a notes file", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "notes.json"), "[1, 2]");

    const result = await quill(["list"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`✗ ${join(dir, "notes.json")} doesn't look like a quill notes file.`);
  });

  it("hides the stack trace of an unexpected error unless --debug is passed", async () => {
    const dir = await tempDir();
    // NOTE_DIR pointing at a file, not a folder, fails in a way quill doesn't anticipate.
    const file = join(dir, "not-a-folder");
    await writeFile(file, "");

    const plain = await quill(["list"], { env: { NOTE_DIR: file } });
    const debug = await quill(["list", "--debug"], { env: { NOTE_DIR: file } });

    expect(plain.code).toBe(1);
    expect(plain.stderr).toMatch(/^  ✗ Something went wrong: .+\n    Run the command again with --debug to see the details.\n$/);
    expect(debug.code).toBe(1);
    expect(debug.stderr).toMatch(/\n\s+at /);
  });
});
