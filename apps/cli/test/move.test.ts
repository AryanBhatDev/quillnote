import { Database } from "bun:sqlite";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, watch } from "node:fs";
import { chmod, copyFile, mkdir, readdir, readFile, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { openNotes } from "../src/store/notes.js";
import { quill, seed, tempDir, with02Keys } from "./helpers.js";
import { note } from "./scenarios.js";
import { KEY, terminal } from "./terminal.js";

type File = "notes.json" | "notes.db";
const FILES = ["notes.json", "notes.db"] as const;
const fixture = (name: string) => join(import.meta.dirname, "fixtures", name);
const backupOf = (file: File) => file.replace("notes", "notes.0.2-backup");
const MOVE = ["migrate", "--to", "sqlite"];
const byId = (notes: Note[]) => [...notes].sort((a, b) => (a.id < b.id ? -1 : 1));
/** The files in the folder, without the empty ones: macOS keeps two beside a database, and a killed move leaves its lock. */
const names = async (dir: string) => (await readdir(dir)).filter((name) => !/^(notes\.db-(wal|shm)|\.notes\.moving)$/.test(name)).sort();
const hash = async (path: string) => createHash("sha256").update(await readFile(path)).digest("hex");

/** Writes notes the way 0.2 does. */
async function write02(dir: string, file: File, notes: readonly Note[]) {
  if (file === "notes.json") return writeFile(join(dir, file), `${JSON.stringify({ version: 1, notes }, null, 2)}\n`);
  const db = new Database(join(dir, file));
  db.run("CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, tags TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)");
  db.run("PRAGMA user_version = 1");
  const insert = db.prepare("INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?)");
  db.transaction(() => {
    for (const n of notes) insert.run(n.id, n.title, n.body, JSON.stringify(n.tags), n.createdAt, n.updatedAt);
  })();
  insert.finalize();
  db.close();
}

/** The notes in a real 0.2 file, read without quill. */
async function read02(path: string): Promise<Note[]> {
  if (path.endsWith(".json")) return JSON.parse(await readFile(path, "utf8")).notes;
  const db = new Database(path, { readonly: true });
  try {
    return (db.query("SELECT * FROM notes ORDER BY rowid").all() as Array<Record<string, string>>).map((r) => ({
      id: r.id!, title: r.title!, body: r.body!, tags: JSON.parse(r.tags!), createdAt: r.created_at!, updatedAt: r.updated_at!,
    }));
  } finally {
    db.close();
  }
}

/** A HOME set up by 0.2, with a real 0.2 file. */
async function from02(file: File) {
  const home = await tempDir();
  const dir = join(home, "Notes");
  const config = join(home, ".config", "note", "config.json");
  await mkdir(dir);
  await mkdir(join(home, ".config", "note"), { recursive: true });
  await writeFile(config, JSON.stringify({ dir, format: file === "notes.json" ? "json" : "sqlite" }));
  await copyFile(fixture(`v0.2/${file}`), join(dir, file));
  return { home, dir, config, notes: await read02(fixture(`v0.2/${file}`)), sum: await hash(join(dir, file)) };
}

const listed = async (dir: string): Promise<Note[]> => {
  const result = await quill(["list", "--json"], { env: { NOTE_DIR: dir } });
  expect(result.stderr).toBe("");
  return with02Keys(JSON.parse(result.stdout));
};
const move = (dir: string) => quill(MOVE, { env: { NOTE_DIR: dir } });

describe.each(FILES)("real 0.2 notes in %s", (file) => {
  it("are moved after a yes, exactly as they were, and the old file is kept", async () => {
    const { home, dir, config, notes, sum } = await from02(file);
    const t = await terminal(["list"], { home });
    await t.waitFor(`Move your ${notes.length} notes from Quillnote 0.2 to the new format?`);
    await t.press("y");
    const result = await t.result;

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`Moved ${notes.length} notes to ${join(dir, "notes.db")}`);
    expect(result.stdout).toContain(`Your old file is kept, unchanged, as ${join(dir, backupOf(file))}`);
    expect(result.stdout).toContain("npm install -g quillnote@0.2");
    expect(result.stdout).toContain(notes[0]!.id);
    expect(byId(await listed(dir))).toEqual(byId(notes));
    expect(await hash(join(dir, backupOf(file)))).toBe(sum);
    expect(await names(dir)).toEqual([backupOf(file), "notes.db"].sort());
    expect(JSON.parse(await readFile(config, "utf8")).format).toBe("sqlite");
    // Not asked again.
    expect((await quill(["list"], { home })).code).toBe(0);
  });

  it.each([["n", 1], [KEY.escape, 1], [KEY.enter, 1], [KEY.ctrlC, 130]])("aren't touched after %j", async (key, code) => {
    const { home, dir, config, sum } = await from02(file);
    const settings = await readFile(config, "utf8");
    const t = await terminal([], { home });
    await t.waitFor("Move your");
    await t.press(key);
    const result = await t.result;
    expect(result.code).toBe(code);
    expect(result.stderr).toContain("othing was changed");
    expect(await readdir(dir)).toEqual([file]);
    expect(await hash(join(dir, file))).toBe(sum);
    expect(await readFile(config, "utf8")).toBe(settings);
  });

  it("are moved by quill migrate without a terminal, also with NOTE_DIR and no config", async () => {
    const { dir, notes } = await from02(file);
    const home = await tempDir();
    const result = await quill(MOVE, { home, env: { NOTE_DIR: dir } });
    expect(result).toMatchObject({ code: 0, stderr: "" });
    expect(byId(await listed(dir))).toEqual(byId(notes));
    expect(existsSync(join(home, ".config"))).toBe(false);
    expect((await quill(MOVE, { env: { NOTE_DIR: dir } })).stdout).toContain("Nothing to do");
  });

  it("can't be moved in a read-only folder, and nothing changes", async () => {
    const { dir, sum } = await from02(file);
    await chmod(dir, 0o500);
    const result = await move(dir);
    await chmod(dir, 0o700);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`Can't write to ${dir}.`);
    expect(await readdir(dir)).toEqual([file]);
    expect(await hash(join(dir, file))).toBe(sum);
  });
});

describe.each(FILES)("unusual notes 0.2 accepted in %s", (file) => {
  it("come out the same, in the same order", async () => {
    const dir = await tempDir();
    const at = "2024-01-01T00:00:00.000Z";
    const notes = [
      note({ id: "", title: "", body: "" }),
      note({ id: "UPPER id with spaces/é😀", title: "Odd id" }),
      note({ id: "123456", title: "x".repeat(5_000), body: "line\r\nline\n\n  \t" }),
      note({ id: "aaaaa1", title: "Zero \u0000 byte", body: "a\u0000b\u0000" }),
      note({ id: "aaaaa2", title: "cafe\u0301 \u200d\ufeff", body: "\ufeff𝒳 👩‍👩‍👧 \u2028" }),
      note({ id: "aaaaa3", title: "Tags", tags: ["B", "a", "B", "", "with, comma", "x".repeat(300), "a/b"] }),
      note({ id: "aaaaa4", title: "Dates", createdAt: "yesterday", updatedAt: "" }),
      note({ id: "aaaaa5", title: "Offset", createdAt: "2024-01-01T10:00:00+05:30", updatedAt: "9999-12-31" }),
      note({ id: "aaaaa6", title: "Tie one", updatedAt: at }),
      note({ id: "aaaaa7", title: "Tie two", updatedAt: at }),
      note({ id: "aaaaa8", title: "Large", body: "word café ".repeat(2_000_000) }),
    ];
    await write02(dir, file, notes);
    expect((await move(dir)).stderr).toBe("");
    const after = await listed(dir);
    expect(after.length).toBe(notes.length);
    for (const n of notes) expect(after.find((a) => a.id === n.id)?.body === n.body, n.title).toBe(true);
    const short = (list: Note[]) => list.map((n) => ({ ...n, body: n.body.length }));
    expect(byId(short(after) as never)).toEqual(byId(short(notes) as never));
    const ids = after.map((n) => n.id);
    expect(ids.indexOf("aaaaa6")).toBeLessThan(ids.indexOf("aaaaa7"));
  }, 60_000);

  it("isn't readable by others when the old file wasn't", async () => {
    const dir = await tempDir();
    await write02(dir, file, [note({ id: "aaaaa1", title: "Private" })]);
    await chmod(join(dir, file), 0o600);
    await move(dir);
    for (const name of await names(dir)) expect((await stat(join(dir, name))).mode & 0o777, name).toBe(0o600);
  });
});

it("notes with the same id are all kept, and the new ids are shown", async () => {
  const dir = await tempDir();
  const same = note({ id: "aaaaa1", title: "One" });
  await write02(dir, "notes.json", [same, note({ id: "aaaaa1", title: "Two" }), same]);
  const { stdout } = await move(dir);
  const after = await listed(dir);
  expect(after.map((n) => n.title).sort()).toEqual(["One", "One", "Two"]);
  expect(after.find((n) => n.id === "aaaaa1")?.title).toBe("One");
  for (const n of after) if (n.id !== "aaaaa1") expect(stdout).toContain(`aaaaa1 → ${n.id}`);
});

it("says when notes.json has fields that are only kept in the backup", async () => {
  const dir = await tempDir();
  await write02(dir, "notes.json", [{ ...note({ id: "aaaaa1", title: "One" }), colour: "red" } as Note]);
  expect((await move(dir)).stdout).toContain("(colour) are only in the backup");
});

describe("a damaged file is named, and nothing changes", () => {
  const good = note({ id: "aaaaa1", title: "Good" });
  it.each<[string, string, string]>([
    ["cut short", '{"version":1,"notes":[{"id":"aaa', "isn't valid JSON"],
    ["empty", "", "isn't valid JSON"],
    ["another shape", "[]", "doesn't look like a quill notes file"],
    ["null", "null", "doesn't look like a quill notes file"],
    ["newer", '{"version":2,"notes":[]}', "newer version"],
    ["no body", JSON.stringify({ notes: [good, { ...good, id: "b", body: undefined }] }), 'Note 2 ("Good")'],
    ["number id", JSON.stringify({ notes: [{ ...good, id: 12 }] }), 'no text for "id"'],
    ["no tags", JSON.stringify({ notes: [{ ...good, tags: null }] }), 'no list of "tags"'],
    ["null note", '{"notes":[null]}', "Note 1 in"],
    ["half a character", JSON.stringify({ notes: [{ ...good, body: "\ud83d" }] }), 'a broken character in "body"'],
  ])("%s", async (_, text, problem) => {
    const dir = await tempDir();
    await writeFile(join(dir, "notes.json"), text);
    const result = await move(dir);
    expect(result).toMatchObject({ code: 1, stdout: "" });
    expect(result.stderr).toContain(problem);
    expect(await readdir(dir)).toEqual(["notes.json"]);
    expect(await readFile(join(dir, "notes.json"), "utf8")).toBe(text);
  });

  it("a notes.db with broken pages", async () => {
    const dir = await tempDir();
    const file = join(dir, "notes.db");
    await write02(dir, "notes.db", Array.from({ length: 200 }, (_, i) => note({ id: `n${i}`, title: `Note ${i}`, body: "text ".repeat(300) })));
    const bytes = await readFile(file);
    bytes.fill(0xff, 4096 * 20, 4096 * 22);
    await writeFile(file, bytes);
    const result = await move(dir);
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/damaged|isn't a readable/);
    expect(await readdir(dir)).toEqual(["notes.db"]);
    expect((await readFile(file)).equals(bytes)).toBe(true);
  });
});

describe("going back to 0.2 and returning", () => {
  /** Moves `notes`, changes things in the new version, then puts the backup back and changes it as 0.2 would. */
  async function roundTrip(notes: Note[], here: (dir: string) => void, there: (notes: Note[]) => Note[]) {
    const dir = await tempDir();
    await write02(dir, "notes.json", notes);
    await move(dir);
    here(dir);
    await write02(dir, "notes.json", there(notes));
    const refused = await quill(["list"], { env: { NOTE_DIR: dir } });
    expect(refused.code).toBe(1);
    const { stdout, code } = await move(dir);
    expect(code).toBe(0);
    return { dir, stdout, after: await listed(dir) };
  }
  const old = [note({ id: "aaaaa1", title: "One" }), note({ id: "aaaaa2", title: "Two" })];
  const later = "2030-01-01T00:00:00.000Z";

  it("takes in notes written and edited in 0.2, and keeps those written here", async () => {
    const mine = note({ id: "mine01", title: "Mine" });
    const { after, stdout, dir } = await roundTrip(old, (dir) => seed(dir, [mine]), ([one, two]) => [
      one!, { ...two!, body: "edited in 0.2", updatedAt: later }, note({ id: "theirs", title: "Theirs" }),
    ]);
    expect(byId(after)).toEqual([old[0], { ...old[1], body: "edited in 0.2", updatedAt: later }, mine, note({ id: "theirs", title: "Theirs" })]);
    expect(stdout).toContain("1 note changed in 0.2");
    expect(await names(dir)).toEqual(["notes.0.2-backup.2.json", "notes.0.2-backup.json", "notes.db"]);
  });

  it("keeps an edit made here when 0.2 still has the note as it was moved", async () => {
    const { after } = await roundTrip(old, (dir) => {
      const store = openNotes(dir);
      store.update("aaaaa1", 1, { title: "One", body: "edited here", tags: [] });
      store.close();
    }, (notes) => [...notes, note({ id: "theirs", title: "Theirs" })]);
    expect(after.map((n) => n.id).sort()).toEqual(["aaaaa1", "aaaaa2", "theirs"]);
    expect(after.find((n) => n.id === "aaaaa1")?.body).toBe("edited here");
  });

  it("keeps both when both sides changed a note", async () => {
    const { after, stdout } = await roundTrip(old, (dir) => {
      const store = openNotes(dir);
      store.update("aaaaa1", 1, { title: "One", body: "edited here", tags: [] });
      store.close();
    }, ([one, two]) => [{ ...one!, body: "edited there", updatedAt: later }, two!]);
    expect(after.map((n) => n.body)).toEqual(expect.arrayContaining(["edited here", "edited there"]));
    expect(after).toHaveLength(3);
    expect(stdout).toMatch(/aaaaa1 → \w{6}/);
    expect(stdout).toContain("1 note differed from the one here with the same id");
  });

  it("never deletes: a note deleted in 0.2 comes back, and one deleted here stays in Trash", async () => {
    const { after } = await roundTrip(old, (dir) => {
      const store = openNotes(dir);
      store.trash(["aaaaa1"]);
      store.close();
    }, ([one]) => [one!]);
    expect(after).toEqual([old[1]]);
  });

  it("brings back a note deleted here and then edited in 0.2", async () => {
    const { after } = await roundTrip(old, (dir) => {
      const store = openNotes(dir);
      store.trash(["aaaaa1"]);
      store.close();
    }, ([one, two]) => [{ ...one!, body: "edited there", updatedAt: later }, two!]);
    expect(after).toHaveLength(2);
    expect(after.find((n) => n.id === "aaaaa1")?.body).toBe("edited there");
  });

  it("moves a notes.json that 0.2 wrote beside a notes.db this version made", async () => {
    const dir = await tempDir();
    seed(dir, [note({ id: "mine01", title: "Mine" })]);
    await copyFile(fixture("v0.2/notes.json"), join(dir, "notes.json"));
    expect((await move(dir)).code).toBe(0);
    expect(byId(await listed(dir))).toEqual(byId([note({ id: "mine01", title: "Mine" }), ...(await read02(fixture("v0.2/notes.json")))]));
  });
});

it.each(FILES)("notes set aside to go back to 0.2 with %s come back too", async (file) => {
  const { home, dir, notes } = await from02(file);
  const { stdout } = await quill(MOVE, { home });
  expect((await quill(["new", "Written here"], { home })).code).toBe(0);
  // The mv and cp the message says to run, twice: the second time must not write over anything.
  const commands = stdout.split("\n").map((l) => l.trim()).filter((l) => /^(test|mv|cp) /.test(l)).join("\n");
  for (let n = 0; n < 2; n++) await promisify(execFile)("sh", ["-c", `${commands}\ntrue`]);
  expect(byId(await read02(join(dir, file)))).toEqual(byId(notes));

  const back = await quill(MOVE, { home });
  expect(back).toMatchObject({ code: 0, stderr: "" });
  expect(back.stdout).toContain("notes.new.db.old");
  const after = await listed(dir);
  expect(byId(after.filter((n) => n.title !== "Written here"))).toEqual(byId(notes));
  expect(after).toHaveLength(notes.length + 1);
  expect(await names(dir)).not.toContain("notes.new.db");
});

it("going back with the printed commands keeps notes that are only in the -wal file, as after a crash", async () => {
  const { home, dir, notes } = await from02("notes.db");
  const { stdout } = await quill(MOVE, { home });
  // What a killed quill leaves: a saved note that hasn't reached notes.db itself.
  const crashed = await tempDir();
  for (const name of ["notes.db"]) await copyFile(join(dir, name), join(crashed, name));
  const store = openNotes(crashed);
  store.create({ title: "Only in the wal" });
  for (const name of ["notes.db", "notes.db-wal"]) await copyFile(join(crashed, name), join(dir, name));
  store.close();
  expect((await stat(join(dir, "notes.db-wal"))).size).toBeGreaterThan(0);

  const commands = stdout.split("\n").map((l) => l.trim()).filter((l) => /^(test|mv|cp) /.test(l)).join("\n");
  for (let n = 0; n < 2; n++) await promisify(execFile)("sh", ["-c", `${commands}\ntrue`]);
  expect(byId(await read02(join(dir, "notes.db")))).toEqual(byId(notes));
  expect((await quill(MOVE, { home })).stderr).toBe("");
  expect((await listed(dir)).map((n) => n.title).sort()).toEqual([...notes.map((n) => n.title), "Only in the wal"].sort());
});

it("0.2 can't save into the replaced notes.db, even if it opened it before the move", async () => {
  const { dir, notes } = await from02("notes.db");
  const old = new Database(join(dir, "notes.db"));
  try {
    old.query("SELECT count(*) FROM notes").get();
    expect((await promisify(execFile)(process.execPath, [fixture("move-notes.ts"), dir])).stdout).toContain("moved 1");
    // SQLite sees that the file at this path is another one now. 0.2 shows the error, so its user knows.
    expect(() => old.run("INSERT INTO notes VALUES ('late01', 'Late', '', '[]', '', '')")).toThrow(/readonly|disk I.O error/);
  } finally {
    old.close();
  }
  expect(byId(await listed(dir))).toEqual(byId(notes));
});

it("a save 0.2 was killed in the middle of is undone, as 0.2 would", async () => {
  const other = await tempDir();
  const dir = await tempDir();
  const notes = Array.from({ length: 300 }, (_, i) => note({ id: `n${i}`, title: `Note ${i}`, body: "text ".repeat(500) }));
  await write02(other, "notes.db", notes);
  const db = new Database(join(other, "notes.db"));
  db.run("PRAGMA cache_size = 5");
  db.run("BEGIN");
  db.run("UPDATE notes SET body = 'half done' || body");
  for (const name of ["notes.db", "notes.db-journal"]) await copyFile(join(other, name), join(dir, name));
  db.run("ROLLBACK");
  db.close();
  expect((await stat(join(dir, "notes.db-journal"))).size).toBeGreaterThan(0);

  expect((await move(dir)).stderr).toBe("");
  expect(byId(await listed(dir))).toEqual(byId(notes));
  expect(byId(await read02(join(dir, "notes.0.2-backup.db")))).toEqual(byId(notes));
});

describe("quill with 0.2 notes in the folder", () => {
  it("asks before the app opens, and a yes opens it with the moved notes", async () => {
    const { home, dir, notes, sum } = await from02("notes.json");
    const t = await terminal([], { home });
    await t.waitFor(`Move your ${notes.length} notes from Quillnote 0.2 to the new format?`);
    expect(t.frames()).toBe(0);
    expect(await readdir(dir)).toEqual(["notes.json"]);

    await t.press("y");
    const screen = await t.waitFor("q quit");
    expect(screen).not.toContain("Move your");
    for (const { title } of notes.slice(0, 3)) expect(screen).toContain(title.slice(0, 12));
    // Only the app has the terminal: the question is gone.
    expect(t.mounted()).toBe(1);
    await t.press("q");
    const result = await t.result;
    expect(result).toMatchObject({ code: 0, stderr: "" });
    expect(result.stdout).toContain(`Moved ${notes.length} notes`);
    expect(byId(await listed(dir))).toEqual(byId(notes));
    expect(await hash(join(dir, "notes.0.2-backup.json"))).toBe(sum);
  });

  it("never opens the app after a no, and leaves the files and the terminal alone", async () => {
    const { home, dir, sum } = await from02("notes.json");
    const t = await terminal([], { home });
    await t.waitFor("Move your");
    await t.press("n");
    const result = await t.result;
    expect(result).toMatchObject({ code: 1, stdout: "" });
    expect(result.stderr).toContain("Your notes weren't moved, and nothing was changed.");
    expect(t.frames()).toBe(0);
    expect(t.mounted()).toBe(0);
    expect(await readdir(dir)).toEqual(["notes.json"]);
    expect(await hash(join(dir, "notes.json"))).toBe(sum);
  });
});

it("moves both when 0.2 left a notes.json and a notes.db, keeping both versions of a note", async () => {
  const dir = await tempDir();
  await write02(dir, "notes.db", [note({ id: "aaaaa1", title: "Newer", updatedAt: "2025-01-01T00:00:00.000Z" }), note({ id: "aaaaa2", title: "Same" })]);
  await write02(dir, "notes.json", [note({ id: "aaaaa1", title: "Older", updatedAt: "2020-01-01T00:00:00.000Z" }), note({ id: "aaaaa2", title: "Same" }), note({ id: "aaaaa3", title: "Only JSON" })]);
  const sums = [await hash(join(dir, "notes.db")), await hash(join(dir, "notes.json"))];
  expect((await move(dir)).code).toBe(0);
  expect((await listed(dir)).map((n) => n.title).sort()).toEqual(["Newer", "Older", "Only JSON", "Same"]);
  expect([await hash(join(dir, "notes.0.2-backup.db")), await hash(join(dir, "notes.0.2-backup.json"))]).toEqual(sums);
});

it("finishes a move that stopped before the old file was renamed, without asking", async () => {
  const { home, dir, notes, sum } = await from02("notes.json");
  await quill(MOVE, { home });
  // As it was between the two renames.
  await rename(join(dir, "notes.0.2-backup.json"), join(dir, "notes.json"));
  const db = new Database(join(dir, "notes.db"));
  db.run("UPDATE moves SET finished = 0");
  db.close();

  expect((await quill(["list"], { home })).code).toBe(0);
  expect(await hash(join(dir, "notes.0.2-backup.json"))).toBe(sum);
  expect(existsSync(join(dir, "notes.json"))).toBe(false);
  expect(byId(await listed(dir))).toEqual(byId(notes));
});

it("a -wal file left without its notes.db isn't mixed into the moved notes", async () => {
  const other = await tempDir();
  const dir = await tempDir();
  const store = openNotes(other);
  store.create({ title: "From elsewhere" });
  await copyFile(join(other, "notes.db-wal"), join(dir, "notes.db-wal"));
  store.close();
  await copyFile(fixture("v0.2/notes.json"), join(dir, "notes.json"));
  expect((await move(dir)).code).toBe(0);
  expect(byId(await listed(dir))).toEqual(byId(await read02(fixture("v0.2/notes.json"))));
  expect(await readdir(dir)).toContain("notes.db-wal.old");
});

it("follows a notes.db that's a link, so it stays a link", async () => {
  const { dir, notes } = await from02("notes.db");
  const real = await tempDir();
  await rename(join(dir, "notes.db"), join(real, "notes.db"));
  await symlink(join(real, "notes.db"), join(dir, "notes.db"));
  expect((await move(dir)).code).toBe(0);
  expect(await names(real)).toEqual(["notes.0.2-backup.db", "notes.db"]);
  expect(byId(await listed(dir))).toEqual(byId(notes));
});

it("an old config that says json for an empty folder is changed, so 0.2 can't show an empty list later", async () => {
  const { home, dir, config } = await from02("notes.json");
  await rm(join(dir, "notes.json"));
  expect((await quill(["new", "Hello"], { home })).code).toBe(0);
  expect(JSON.parse(await readFile(config, "utf8"))).toEqual({ dir, format: "sqlite" });
});

const many = Array.from({ length: 400 }, (_, i) =>
  note({ id: `n${String(i).padStart(5, "0")}`, title: `Note ${i}`, body: `text ${i} `.repeat(3_000), tags: ["kept"] }));

describe.each(FILES)("moving %s", (file) => {
  it("killed at any moment leaves everything, and running it again finishes", async () => {
    const start = async () => {
      const dir = await tempDir();
      await write02(dir, file, many);
      return dir;
    };
    const full = await start();
    const sum = await hash(join(full, file));
    const began = Date.now();
    await promisify(execFile)(process.execPath, [fixture("move-notes.ts"), full]);
    const took = Date.now() - began;
    const reached = new Set<string>();

    // Kill at each change of the folder's names, then at evenly spread moments.
    for (let round = 0; round < 24; round++) {
      const dir = await start();
      const child = spawn(process.execPath, [fixture("move-notes.ts"), dir]);
      const ended = new Promise((resolve) => child.on("close", resolve));
      if (round < 12) {
        let changes = 0;
        const watcher = watch(dir, () => void (++changes > round && child.kill("SIGKILL")));
        await ended;
        watcher.close();
      } else {
        const timer = setTimeout(() => child.kill("SIGKILL"), (took * (round - 11)) / 13);
        await ended;
        clearTimeout(timer);
      }
      const found = await readdir(dir);
      reached.add(found.map((n) => n.replace(/[0-9a-f]{8}/, "*")).sort().join(" "));
      // The original is there in full, under its old name or its new one.
      const kept = found.filter((n) => n === file || n === backupOf(file));
      expect((await Promise.all(kept.map((n) => hash(join(dir, n))))).includes(sum), found.join(" ")).toBe(true);

      expect((await move(dir)).stderr).toBe("");
      expect(byId(await listed(dir))).toEqual(many);
      expect(await names(dir)).toEqual([backupOf(file), "notes.db"].sort());
      expect(await hash(join(dir, backupOf(file)))).toBe(sum);
    }
    if (process.env.QUILL_TEST_VERBOSE) console.log(file, took, [...reached]);
    expect(reached.size, "different moments").toBeGreaterThan(2);
  }, 180_000);

  it("while 0.2 saves another note loses neither", async () => {
    for (let round = 0; round < 6; round++) {
      const dir = await tempDir();
      await write02(dir, file, many);
      const late = note({ id: "late01", title: "Late" });
      const child = spawn(process.execPath, [fixture("move-notes.ts"), dir]);
      const ended = new Promise((resolve) => child.on("close", resolve));
      let changes = 0;
      let saved = false;
      const save = async () => {
        if (file === "notes.json") {
          // 0.2 reads the file, then renames a new one over it.
          const old = await readFile(join(dir, file), "utf8").catch(() => undefined);
          if (old === undefined) return;
          await writeFile(join(dir, "x.tmp"), JSON.stringify({ version: 1, notes: [...JSON.parse(old).notes, late] }));
          await rename(join(dir, "x.tmp"), join(dir, file));
        } else await write02(dir, file, [late]);
        saved = true;
      };
      const saving: Promise<void>[] = [];
      const watcher = watch(dir, () => void (changes++ === round && saving.push(save().catch(() => undefined))));
      await ended;
      watcher.close();
      await Promise.all(saving);
      await move(dir);
      expect(byId(await listed(dir)), `round ${round}`).toEqual(saved ? byId([...many, late]) : many);
    }
  }, 120_000);

  it("in two programs at once moves the notes once", async () => {
    const dir = await tempDir();
    await write02(dir, file, many);
    const run = promisify(execFile);
    const outs = await Promise.all([1, 2, 3].map(() => run(process.execPath, [fixture("move-notes.ts"), dir])));
    expect(outs.map((o) => /moved (\d)/.exec(o.stdout)?.[1]).sort()).toEqual(["0", "0", "1"]);
    expect(byId(await listed(dir))).toEqual(many);
    expect(await names(dir)).toEqual([backupOf(file), "notes.db"].sort());
  }, 60_000);
});

it("a notes.db that a sync program replaces during the move isn't overwritten", async () => {
  let replaced = 0;
  for (let round = 0; round < 6; round++) {
    const dir = await tempDir();
    const other = await tempDir();
    await write02(dir, "notes.db", many);
    await write02(other, "notes.db", [...many, note({ id: "synced", title: "From another computer" })]);
    const child = spawn(process.execPath, [fixture("move-notes.ts"), dir]);
    const ended = new Promise((resolve) => child.on("close", resolve));
    let changes = 0;
    const syncing: Promise<unknown>[] = [];
    const watcher = watch(dir, (_, name) => {
      // While the new database is being built, so well before it's put in place.
      if (!/^notes\.db\.[0-9a-f]{8}\.moving/.test(String(name)) || changes++ !== round) return;
      syncing.push(rename(join(other, "notes.db"), join(dir, "notes.db")).then(() => replaced++));
    });
    await ended;
    watcher.close();
    await Promise.all(syncing);
    await move(dir);
    const kept = await names(dir);
    const all = (await listed(dir)).map((n) => n.id);
    if (syncing.length > 0) expect(all, `round ${round}: ${kept.join(" ")}`).toContain("synced");
  }
  expect(replaced).toBeGreaterThan(0);
}, 120_000);

// A real, tiny disk. Making one needs no administrator rights on macOS only. Elsewhere,
// name an empty 60 MB one, such as from docker run --tmpfs /small:size=60m.
const smallDisk = process.env.QUILL_TEST_SMALL_DISK;
describe.runIf(process.platform === "darwin" || smallDisk).each(FILES)("a disk too full to move %s", (file) => {
  it("leaves only the original, and works once there's space", async () => {
    const run = promisify(execFile);
    const folder = await tempDir();
    const [image, disk] = [join(folder, "disk.dmg"), smallDisk ?? join(folder, "disk")];
    if (!smallDisk) {
      await run("hdiutil", ["create", "-size", "60m", "-fs", "HFS+", "-volname", "quill-test", image]);
      await run("hdiutil", ["attach", image, "-nobrowse", "-mountpoint", disk]);
    }
    try {
      const dir = join(disk, "Notes");
      await mkdir(dir);
      await write02(dir, file, many);
      const sum = await hash(join(dir, file));
      await writeFile(join(disk, "filler"), Buffer.alloc(35 << 20, 1));
      const result = await move(dir);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain("is full");
      expect(await readdir(dir)).toEqual([file]);
      expect(await hash(join(dir, file))).toBe(sum);
      await rm(join(disk, "filler"));
      expect((await move(dir)).stderr).toBe("");
      expect(byId(await listed(dir))).toEqual(many);
    } finally {
      if (smallDisk) for (const name of ["Notes", "filler"]) await rm(join(disk, name), { recursive: true, force: true });
      else await run("hdiutil", ["detach", disk, "-force"]);
    }
  }, 60_000);
});
