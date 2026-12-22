import { spawn } from "node:child_process";
import { chmod, copyFile, readdir, readFile, stat, truncate, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../src/store/open.js";
import { openNotes } from "../src/store/notes.js";
import { STEPS } from "../src/store/schema.js";
import { tempDir } from "./helpers.js";

const fixture = (name: string) => join(import.meta.dirname, "fixtures", name);

/** Starts another program writing notes to `dir`. `saved` fills with the ids it reports. */
function writer(dir: string, name: string, count?: number) {
  const child = spawn(process.execPath, [fixture("write-notes.ts"), dir, name, ...(count ? [String(count)] : [])]);
  let out = "";
  let err = "";
  child.stdout.on("data", (chunk) => (out += chunk));
  child.stderr.on("data", (chunk) => (err += chunk));
  const ended = new Promise<void>((resolve) => child.on("close", () => resolve()));
  // The last line may be cut short by the kill.
  return { child, ended, saved: () => out.split("\n").slice(0, -1), errors: () => err };
}

/** Fails unless SQLite and the search index both find nothing wrong. */
function expectSound(dir: string) {
  const db = openDatabase(dir, false)!;
  expect(db.all("PRAGMA integrity_check")).toEqual([{ integrity_check: "ok" }]);
  expect(db.all("PRAGMA foreign_key_check")).toEqual([]);
  db.exec("INSERT INTO search (search, rank) VALUES ('integrity-check', 1)");
  db.close();
}

describe("the notes database", () => {
  it("creates nothing until the first write", async () => {
    const dir = await tempDir();
    const notes = openNotes(dir);

    expect(notes.list()).toEqual([]);
    expect(await readdir(dir)).toEqual([]);

    const made = notes.create({ title: "Hello", body: "# Hi", tags: ["Work, home"] });
    expect(made.id).toMatch(/^[0-9a-z]{6}$/);
    expect(notes.get(made.id)).toEqual(made);
    expect(made.tags).toEqual(["work", "home"]);
    notes.close();
  });

  it("keeps the search index in step through edits, tag changes and deletes", async () => {
    const dir = await tempDir();
    const notes = openNotes(dir);
    const first = notes.create({ title: "One", body: "café", tags: ["a"] });
    const second = notes.create({ title: "Two", body: "two" });
    notes.update(first.id, 1, { title: "One again", body: "東京", tags: ["b", "a"] });
    expect(notes.get(first.id)).toMatchObject({ body: "東京", tags: ["b", "a"], revision: 2 });
    expect(notes.remove(second.id)).toBe(true);
    expect(notes.remove(second.id)).toBe(false);
    notes.close();
    expectSound(dir);
  });

  it("keeps both texts when the note changed after it was read", async () => {
    const dir = await tempDir();
    const mine = openNotes(dir);
    const theirs = openNotes(dir);
    const { id, revision } = mine.create({ title: "Plan", body: "first" });

    theirs.update(id, revision, { title: "Plan", body: "theirs", tags: [] });
    const saved = mine.update(id, revision, { title: "Plan", body: "mine", tags: [] })!;

    expect(saved.conflict).toBe(true);
    expect(mine.get(id)?.body).toBe("theirs");
    expect(theirs.get(saved.note.id)?.body).toBe("mine");
    mine.close();
    theirs.close();
  });

  it("loses nothing when two programs write at once, from an empty folder", async () => {
    const dir = await tempDir();
    // They start together, so they also race to make the database.
    const writers = ["a", "b", "c", "d"].map((name) => writer(dir, name, 20));
    await Promise.all(writers.map((w) => w.ended));

    expect(writers.map((w) => w.errors())).toEqual(["", "", "", ""]);
    const notes = openNotes(dir);
    expect(notes.list().map((n) => n.id).sort()).toEqual(writers.flatMap((w) => w.saved()).sort());
    expect(notes.list()).toHaveLength(80);
    notes.close();
    expectSound(dir);
  });

  it("has every saved note, whole, after the program writing them is killed", async () => {
    const dir = await tempDir();
    for (let round = 0; round < 5; round++) {
      const w = writer(dir, `r${round}`);
      while (w.saved().length < 3 + round) await new Promise((resolve) => setTimeout(resolve, 1));
      w.child.kill("SIGKILL");
      await w.ended;
      const notes = openNotes(dir);
      for (const id of w.saved()) expect(notes.get(id)?.body).toHaveLength(25_000);
      notes.close();
      expectSound(dir);
    }
  });
});

describe("moving saved notes from the -wal file into the database", () => {
  it("keeps the -wal file small while another program has the notes open", async () => {
    const dir = await tempDir();
    const app = openNotes(dir);
    const { id } = app.create({ title: "Open in the app" });
    const command = openNotes(dir);
    for (let i = 0; i < 40; i++) command.create({ title: `Note ${i}`, body: "text ".repeat(50_000) });

    // 10 MB of text was written. Without checkpoints it would all still be there.
    expect((await stat(join(dir, "notes.db-wal"))).size).toBeLessThan(6_000_000);
    expect(app.list()).toHaveLength(41);
    expect(app.get(id)?.title).toBe("Open in the app");
    command.close();
    app.close();
    expectSound(dir);
  }, 30_000);

  it("never lets SQLite start a checkpoint by itself, which can damage the file before 3.51.3", async () => {
    const dir = await tempDir();
    const db = openDatabase(dir, true)!;
    expect(db.get("PRAGMA wal_autocheckpoint")).toEqual({ wal_autocheckpoint: 0 });
    db.close();
  });

  it("isn't started by a program that ends without closing the notes, while another has them open", async () => {
    const dir = await tempDir();
    const app = openNotes(dir);
    app.create({ title: "Open in the app" });
    const before = (await stat(join(dir, "notes.db-wal"))).size;
    expect(before).toBeGreaterThan(0);

    const child = spawn(process.execPath, [fixture("leave-open.ts"), dir]);
    expect(await new Promise((resolve) => child.on("close", resolve))).toBe(0);

    expect((await stat(join(dir, "notes.db-wal"))).size).toBe(before);
    app.close();
  });
});

describe("upgrading the database", () => {
  const next = { version: 3, sql: "ALTER TABLE notes ADD COLUMN colour TEXT;" };

  it("copies it first, and the copy still opens in the version before", async () => {
    const dir = await tempDir();
    const notes = openNotes(dir);
    const { id } = notes.create({ title: "Kept", body: "text" });
    notes.close();

    // What an upgrade killed while copying leaves behind.
    await writeFile(join(dir, "notes.db.v2.bak.0a1b2c3d.tmp"), "half a copy");
    const db = openDatabase(dir, false, [...STEPS, next])!;
    expect((await readdir(dir)).filter((name) => name.endsWith(".tmp"))).toEqual([]);
    expect(db.get("SELECT colour, title FROM notes")).toEqual({ colour: null, title: "Kept" });
    db.close();
    expect(() => openNotes(dir).list()).toThrow("was written by a newer version of quill");

    const old = await tempDir();
    await copyFile(join(dir, "notes.db.v2.bak"), join(old, "notes.db"));
    const before = openNotes(old);
    expect(before.get(id)?.body).toBe("text");
    before.close();
  });

  it("lets one program read while another writes in a copy that's been put back", async () => {
    const dir = await tempDir();
    const notes = openNotes(dir);
    notes.create({ title: "First" });
    notes.create({ title: "Second" });
    notes.close();
    openDatabase(dir, false, [...STEPS, next])!.close();

    const old = await tempDir();
    await copyFile(join(dir, "notes.db.v2.bak"), join(old, "notes.db"));
    const reader = openNotes(old);
    const reading = reader.each()[Symbol.iterator]();
    reading.next();
    const writer = openNotes(old);
    writer.create({ title: "Third" });
    expect(writer.list()).toHaveLength(3);
    writer.close();
    reading.return?.();
    reader.close();
  }, 20_000);

  it("stops an older program that still has the notes open from writing", async () => {
    const dir = await tempDir();
    const older = openNotes(dir);
    const { id, revision } = older.create({ title: "Kept", body: "text" });
    openDatabase(dir, false, [...STEPS, next])!.close();

    const newer = "was written by a newer version of quill";
    expect(() => older.create({ title: "Late" })).toThrow(newer);
    expect(() => older.update(id, revision, { title: "Late", body: "", tags: [] })).toThrow(newer);
    expect(() => older.remove(id)).toThrow(newer);
    expect(older.list().map((n) => n.title)).toEqual(["Kept"]);
    older.close();
  });

  it("changes nothing when a step fails half way", async () => {
    const dir = await tempDir();
    const notes = openNotes(dir);
    notes.create({ title: "Kept" });
    notes.close();

    const broken = { version: 4, sql: "DELETE FROM notes; SELECT * FROM nowhere;" };
    expect(() => openDatabase(dir, false, [...STEPS, next, broken])).toThrow();

    const after = openNotes(dir);
    expect(after.list().map((n) => n.title)).toEqual(["Kept"]);
    after.close();
    expectSound(dir);
  });
});

describe("folders that can't be used", () => {
  it.each(["notes.json", "notes.db"])("refuses real 0.2 notes in %s and leaves the file as it was", async (name) => {
    const dir = await tempDir();
    await copyFile(fixture(`v0.2/${name}`), join(dir, name));
    const notes = openNotes(dir);

    expect(() => notes.list()).toThrow("has notes from Quillnote 0.2");
    expect(() => notes.create({ title: "New" })).toThrow("has notes from Quillnote 0.2");

    expect(await readdir(dir)).toEqual([name]);
    expect(await readFile(join(dir, name))).toEqual(await readFile(fixture(`v0.2/${name}`)));
  });

  it("reads notes in a read-only folder and says why it can't write", async () => {
    const dir = await tempDir();
    const setup = openNotes(dir);
    setup.create({ title: "Kept" });
    setup.close();
    const files = await readdir(dir);
    await Promise.all(files.map((f) => chmod(join(dir, f), 0o400)));
    await chmod(dir, 0o500);
    try {
      const notes = openNotes(dir);
      expect(notes.list().map((n) => n.title)).toEqual(["Kept"]);
      expect(() => notes.create({ title: "New" })).toThrow(`Can't write to ${dir}.`);
      notes.close();
    } finally {
      await chmod(dir, 0o700);
    }
  });

  it("names a damaged file, whether it's the start or the middle that's gone", async () => {
    const dir = await tempDir();
    const file = join(dir, "notes.db");
    await writeFile(file, "just some text, long enough to have a header ".repeat(10));
    expect(() => openNotes(dir).list()).toThrow(`${file} isn't a readable SQLite database.`);

    const cut = await tempDir();
    const setup = openNotes(cut);
    for (let i = 0; i < 20; i++) setup.create({ title: `Note ${i}`, body: "text ".repeat(5_000) });
    setup.close();
    const db = openDatabase(cut, false)!;
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    db.close();
    await truncate(join(cut, "notes.db"), 60_000);
    expect(() => [...openNotes(cut).each()]).toThrow("isn't a readable SQLite database.");
  });
});
