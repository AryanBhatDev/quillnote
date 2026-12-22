import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { quill, seed, tempDir } from "./helpers.js";

describe("quill new", () => {
  it("saves a one-line note and prints its id", async () => {
    const dir = await tempDir();

    const result = await quill(["new", "Buy milk"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(0);
    const [note, ...others] = await listed(dir);
    if (!note) throw new Error("nothing was saved");
    expect(others).toEqual([]);
    expect(note.title).toBe("Buy milk");
    expect(note.body).toBe("");
    expect(note.tags).toEqual([]);
    expect(note.id).toMatch(/^[0-9a-z]{6}$/);
    expect(new Date(note.createdAt).toISOString()).toBe(note.createdAt);
    expect(note.updatedAt).toBe(note.createdAt);
    expect(result.stdout).toBe(`  ✓ Saved ${note.id}  Buy milk\n`);
  });
});

const listed = async (dir: string): Promise<Note[]> => JSON.parse((await quill(["list", "--json"], { env: { NOTE_DIR: dir } })).stdout);

const note = (id: string, title: string, updatedAt: string) => ({
  id,
  title,
  body: "",
  tags: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt,
});

describe("quill new writing to disk", () => {
  it("creates the notes folder if needed and leaves only the database behind", async () => {
    const dir = join(await tempDir(), "nested", "notes");

    await quill(["new", "One"], { env: { NOTE_DIR: dir } });
    await quill(["new", "Two"], { env: { NOTE_DIR: dir } });

    // Some macOS versions of SQLite keep empty -wal and -shm files after the last program closes.
    expect((await readdir(dir)).filter((name) => !/^notes\.db-(wal|shm)$/.test(name))).toEqual(["notes.db"]);
    expect((await listed(dir)).map((n) => n.title).sort()).toEqual(["One", "Two"]);
  });
});

describe("quill new with more than one line", () => {
  it("uses the first line as the title and the rest as the body", async () => {
    const dir = await tempDir();

    await quill(["new", "Shopping\n\n- milk\n- eggs"], { env: { NOTE_DIR: dir } });

    const [note] = await listed(dir);
    expect(note?.title).toBe("Shopping");
    expect(note?.body).toBe("- milk\n- eggs");
  });

  it("joins unquoted words into one title", async () => {
    const dir = await tempDir();

    const result = await quill(["new", "Buy", "milk"], { env: { NOTE_DIR: dir } });

    expect(result.stdout).toMatch(/Saved \w{6}  Buy milk\n$/);
  });
});

describe("quill list", () => {
  it("shows a note saved with quill new", async () => {
    const dir = await tempDir();
    const saved = await quill(["new", "Buy milk"], { env: { NOTE_DIR: dir } });
    const id = /Saved (\w{6})/.exec(saved.stdout)?.[1];

    const result = await quill(["list"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(new RegExp(`^  ${id}  Buy milk  `));
  });

  it("lists notes most recently edited first", async () => {
    const dir = await tempDir();
    seed(dir, [
      note("aaaaaa", "Oldest", "2026-01-01T00:00:00.000Z"),
      note("cccccc", "Newest", "2026-03-01T00:00:00.000Z"),
      note("bbbbbb", "Middle", "2026-02-01T00:00:00.000Z"),
    ]);

    const result = await quill(["list"], { env: { NOTE_DIR: dir } });

    const titles = result.stdout.split("\n").filter(Boolean).map((line) => line.slice(10, 16));
    expect(titles).toEqual(["Newest", "Middle", "Oldest"]);
  });

  it("lines up the date column across titles of different lengths", async () => {
    const dir = await tempDir();
    seed(dir, [
      note("aaaaaa", "Short", "2026-01-01T00:00:00.000Z"),
      note("bbbbbb", "A much longer title", "2026-02-01T00:00:00.000Z"),
    ]);

    const lines = (await quill(["list"], { env: { NOTE_DIR: dir } })).stdout.split("\n").filter(Boolean);

    const dateColumn = lines.map((line) => line.search(/\d{4}-\d{2}-\d{2}/));
    expect(dateColumn[0]).toBe(dateColumn[1]);
  });

  it("teaches how to write the first note when there are none", async () => {
    const dir = await tempDir();

    const result = await quill(["list"], { env: { NOTE_DIR: dir } });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe('  No notes yet.\n  Write your first with quill new "text".\n');
  });
});

describe("quill list with worst-case titles", () => {
  it("cuts very long titles with an ellipsis", async () => {
    const dir = await tempDir();
    seed(dir, [note("aaaaaa", "x".repeat(500), "2026-01-01T00:00:00.000Z")]);

    const result = await quill(["list"], { env: { NOTE_DIR: dir } });

    expect(result.stdout).toContain(`  aaaaaa  ${"x".repeat(49)}…  `);
  });

  it("keeps the date column aligned when a title has emoji or wide characters", async () => {
    const dir = await tempDir();
    seed(dir, [
      note("aaaaaa", "🎉🎉 party", "2026-01-01T00:00:00.000Z"),
      note("bbbbbb", "日本語のメモ", "2026-02-01T00:00:00.000Z"),
      note("cccccc", "abcdefghijkl", "2026-03-01T00:00:00.000Z"),
    ]);

    const lines = (await quill(["list"], { env: { NOTE_DIR: dir } })).stdout.split("\n").filter(Boolean);

    // "🎉🎉 party" is 10 columns, "日本語のメモ" 12, "abcdefghijkl" 12: every row pads to 12.
    expect(lines).toEqual([
      expect.stringMatching(/^  cccccc  abcdefghijkl  \d{4}-/),
      expect.stringMatching(/^  bbbbbb  日本語のメモ  \d{4}-/),
      expect.stringMatching(/^  aaaaaa  🎉🎉 party    \d{4}-/),
    ]);
  });
});
