import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { quill, tempDir } from "./helpers.js";

describe("quill new", () => {
  it("saves a one-line note to notes.json and prints its id", async () => {
    const dir = await tempDir();

    const result = await quill(["new", "Buy milk"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(0);
    const file = JSON.parse(await readFile(join(dir, "notes.json"), "utf8"));
    expect(file.version).toBe(1);
    expect(file.notes).toHaveLength(1);
    const note = file.notes[0];
    expect(note.title).toBe("Buy milk");
    expect(note.body).toBe("");
    expect(note.tags).toEqual([]);
    expect(note.id).toMatch(/^[0-9a-z]{6}$/);
    expect(new Date(note.createdAt).toISOString()).toBe(note.createdAt);
    expect(note.updatedAt).toBe(note.createdAt);
    expect(result.stdout).toBe(`  ✓ Saved ${note.id}  Buy milk\n`);
  });
});
