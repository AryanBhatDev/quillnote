import { existsSync } from "node:fs";
import { chmod, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { jsonStore } from "../src/store/json.js";
import { quill, tempDir } from "./helpers.js";
import { note } from "./scenarios.js";

const fixtures: Note[] = [
  note({
    id: "k3f9a2",
    title: "Groceries",
    body: "- milk\n- eggs",
    tags: ["home", "errands"],
    createdAt: "2026-01-02T08:00:00.000Z",
    updatedAt: "2026-01-03T10:30:00.000Z",
  }),
  note({ id: "e1e1e1", title: "🎉 Launch party 👩‍👩‍👧", body: "Bring 🍰 and 🇯🇵 snacks", tags: ["🎉"] }),
  note({ id: "r7r7r7", title: "רשימת קניות", body: "חלב וביצים\n\n> quoted\n", tags: ["בית"], updatedAt: "2026-01-02T00:00:00.123Z" }),
];

/** A HOME with config → ~/Notes as JSON, holding `notes`. */
async function jsonHome(notes: Note[] = fixtures) {
  const home = await tempDir();
  const dir = join(home, "Notes");
  await quill(["config", "--dir", "~/Notes"], { home });
  await jsonStore(dir).import(notes);
  return { home, dir };
}

const listJson = async (home: string) => {
  const result = await quill(["list", "--json"], { home });
  expect(result.code, result.stderr).toBe(0);
  return JSON.parse(result.stdout) as Note[];
};
const savedFormat = async (home: string) =>
  JSON.parse(await readFile(join(home, ".config", "note", "config.json"), "utf8")).format as string;

describe("quill migrate", () => {
  it("moves JSON notes into notes.db, keeps notes.json as a backup and switches the format", async () => {
    const { home, dir } = await jsonHome();
    const before = await listJson(home);

    const result = await quill(["migrate", "--to", "sqlite"], { home });

    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toBe(
      `  ✓ Moved 3 notes to sqlite in ${join(dir, "notes.db")}\n` +
        `    The old file is kept as ${join(dir, "notes.json.bak")}\n`,
    );
    expect(await savedFormat(home)).toBe("sqlite");
    expect(existsSync(join(dir, "notes.json"))).toBe(false);
    expect(existsSync(join(dir, "notes.json.bak"))).toBe(true);
    expect(await listJson(home)).toEqual(before);
  });

  it("round-trips json → sqlite → json without changing a note", async () => {
    const { home, dir } = await jsonHome();
    const original = JSON.parse(await readFile(join(dir, "notes.json"), "utf8")).notes as Note[];

    expect((await quill(["migrate", "--to", "sqlite"], { home })).code).toBe(0);
    const back = await quill(["migrate", "--to", "json"], { home });

    expect(back.code, back.stderr).toBe(0);
    expect(await savedFormat(home)).toBe("json");
    const roundTripped = JSON.parse(await readFile(join(dir, "notes.json"), "utf8")).notes as Note[];
    const byId = (notes: Note[]) => [...notes].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(roundTripped)).toEqual(byId(original));
    expect(existsSync(join(dir, "notes.db.bak"))).toBe(true);
  });

  it("doesn't overwrite an earlier backup", async () => {
    const { home, dir } = await jsonHome();
    await writeFile(join(dir, "notes.json.bak"), "older backup");

    expect((await quill(["migrate", "--to", "sqlite"], { home })).code).toBe(0);

    expect(await readFile(join(dir, "notes.json.bak"), "utf8")).toBe("older backup");
    expect(existsSync(join(dir, "notes.json.bak.2"))).toBe(true);
  });

  it("works on an empty notebook", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Notes"], { home });

    const result = await quill(["migrate", "--to", "sqlite"], { home });

    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toBe(`  ✓ Moved 0 notes to sqlite in ${join(home, "Notes", "notes.db")}\n`);
    expect(await savedFormat(home)).toBe("sqlite");
  });

  it("is a no-op with a clear message when notes are already in that format", async () => {
    const { home, dir } = await jsonHome();

    const result = await quill(["migrate", "--to", "json"], { home });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(`  ✓ Notes are already stored as json in ${join(dir, "notes.json")}. Nothing to do.\n`);
    expect(await readdir(dir)).toEqual(["notes.json"]);
  });

  it("leaves the old notes readable when it can't write the new file", async () => {
    const { home, dir } = await jsonHome();
    await chmod(dir, 0o500);
    try {
      const result = await quill(["migrate", "--to", "sqlite"], { home });

      expect(result.code).toBe(1);
      expect(result.stderr).toMatch(/^  ✗ Can't write to /);
      expect(await savedFormat(home)).toBe("json");
      expect(await listJson(home)).toHaveLength(3);
    } finally {
      await chmod(dir, 0o700);
    }
  });

  it("recovers from an interrupted run that left a new file behind", async () => {
    const { home, dir } = await jsonHome();
    // As if a run stopped after writing notes.db but before switching the config.
    await writeFile(join(dir, "notes.db"), "half-written");
    await writeFile(join(dir, "notes.json.tmp-leftover"), "x");

    const result = await quill(["migrate", "--to", "sqlite"], { home });

    expect(result.code, result.stderr).toBe(0);
    expect(await listJson(home)).toHaveLength(3);
    expect(await readFile(join(dir, "notes.db.bak"), "utf8")).toBe("half-written");
  });

  it("refuses a corrupt notes file instead of migrating nothing", async () => {
    const { home, dir } = await jsonHome();
    await writeFile(join(dir, "notes.json"), "{ nope");

    const result = await quill(["migrate", "--to", "sqlite"], { home });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`${join(dir, "notes.json")} isn't valid JSON.`);
    expect(await savedFormat(home)).toBe("json");
    expect(existsSync(join(dir, "notes.db"))).toBe(false);
  });

  it("needs --to", async () => {
    const { home } = await jsonHome();

    const result = await quill(["migrate"], { home });

    expect(result.code).toBe(2);
    expect(result.stderr).toBe("  ✗ Say which format to move notes to.\n    Run quill migrate --to sqlite or quill migrate --to json.\n");
  });

  it("is a usage error for an unknown format", async () => {
    const { home } = await jsonHome();

    const result = await quill(["migrate", "--to", "xml"], { home });

    expect(result.code).toBe(2);
    expect(result.stderr).toBe('  ✗ Unknown format "xml".\n    Use --to json or --to sqlite.\n');
  });

  it("won't switch the saved format for a NOTE_DIR folder that isn't the saved one", async () => {
    const { home } = await jsonHome();
    const other = await tempDir();

    const result = await quill(["migrate", "--to", "sqlite"], { home, env: { NOTE_DIR: other } });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "  ✗ quill migrate switches the format in your config, which NOTE_DIR folders share.\n" +
        `    Run it without NOTE_DIR, or first save the folder with quill config --dir ${other}.\n`,
    );
    expect(await savedFormat(home)).toBe("json");
  });
});
