import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { quill, tempDir } from "./helpers.js";

describe("quill migrate", () => {
  it("--to sqlite says the notes are already there", async () => {
    const dir = await tempDir();
    await quill(["new", "Kept"], { env: { NOTE_DIR: dir } });

    const result = await quill(["migrate", "--to", "sqlite"], { env: { NOTE_DIR: dir } });

    expect(result).toMatchObject({ code: 0, stdout: `  ✓ Notes are already stored as sqlite in ${join(dir, "notes.db")}. Nothing to do.\n` });
  });

  it("--to json is refused, and says how to get a copy", async () => {
    const dir = await tempDir();
    await quill(["new", "Kept"], { env: { NOTE_DIR: dir } });

    const result = await quill(["migrate", "--to", "json"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "  ✗ Notes are always kept in SQLite now, not JSON.\n    To get a copy as JSON, run quill list --json > my-notes.json.\n",
    );
    expect((await quill(["list"], { env: { NOTE_DIR: dir } })).stdout).toContain("Kept");
  });

  it.each([
    [["migrate"], "Say which format to move notes to.", "Run quill migrate --to sqlite."],
    [["migrate", "--to", "xml"], 'Unknown format "xml".', "Use --to sqlite."],
  ])("%j is a usage error", async (args, message, hint) => {
    const result = await quill(args, { env: { NOTE_DIR: await tempDir() } });

    expect(result).toMatchObject({ code: 2, stderr: `  ✗ ${message}\n    ${hint}\n` });
  });
});
