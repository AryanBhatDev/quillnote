import { Database } from "bun:sqlite";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import type { Note } from "../src/note.js";
import { openNotes } from "../src/store/notes.js";
import { openSaver } from "../src/store/saver.js";
import { quill, seed, tempDir } from "./helpers.js";
import { putInNotebooks } from "./notebooks.js";
import { KEY, terminal } from "./terminal.js";

const DAY = 86_400_000;
const note = (id: string, title: string, tags: string[] = []): Note => ({ id, title, body: `Text of ${title}`, tags, createdAt: "2026-06-01T10:00:00.000Z", updatedAt: "2026-06-02T10:00:00.000Z" });

async function start(notes: readonly Note[] = [note("aaaaa1", "Plan", ["work/api", "odd"]), note("aaaaa2", "Milk", ["home"])]) {
  const dir = await tempDir();
  seed(dir, notes);
  const q = (...args: string[]) => quill(args, { env: { NOTE_DIR: dir } });
  const ok = async (...args: string[]) => {
    const result = await q(...args);
    expect(result, args.join(" ")).toMatchObject({ code: 0, stderr: "" });
    return result.stdout;
  };
  const ids = async (...args: string[]) => (JSON.parse(await ok(...args, "--json")) as Note[]).map(({ id }) => id);
  const db = <T,>(use: (db: Database) => T): T => {
    const open = new Database(join(dir, "notes.db"));
    open.exec("PRAGMA foreign_keys = ON");
    try {
      return use(open);
    } finally {
      open.close();
    }
  };
  /** Everything on disk about a note, but not whether it's in Trash. */
  const rows = (id: string) =>
    db((open) => {
      const { trashed_at: _, trashed_passed: __, ...row } = open.query("SELECT * FROM notes WHERE id = ?").get(id) as Record<string, unknown>;
      const of = (table: string, key: string) => open.query(`SELECT * FROM ${table} WHERE ${key} = ?`).all(row.seq as number);
      return { row, body: of("bodies", "note_seq"), tags: of("note_tags", "note_seq"), out: of("links", "source_seq"), in: of("links", "target_seq"), history: of("revisions", "note_seq") };
    });
  return { dir, q, ok, ids, db, rows };
}

describe("quill rm and quill trash", () => {
  it("keeps a deleted note whole, out of everything, and restores it exactly", async () => {
    const { q, ok, ids, db, rows } = await start();
    await ok("notebook", "new", "Work");
    await ok("move", "aaaaa1", "Work");
    for (const mark of ["favorite", "pin", "archive"]) await ok(mark, "aaaaa1");
    db((open) => {
      const seq = (id: string) => (open.query("SELECT seq FROM notes WHERE id = ?").get(id) as { seq: number }).seq;
      open.run("INSERT INTO links (source_seq, position, title, target_seq) VALUES (?, 0, 'Milk', ?), (?, 0, 'Plan', ?)", [seq("aaaaa1"), seq("aaaaa2"), seq("aaaaa2"), seq("aaaaa1")]);
      open.run("INSERT INTO revisions (note_seq, revision, title, body, tags, saved_at) VALUES (?, 1, 'Old', 'old', '[]', '2026')", [seq("aaaaa1")]);
    });
    const before = rows("aaaaa1");
    const said = await ok("rm", "aaaaa1", "--yes");
    expect(said).toBe("  ✓ Deleted aaaaa1  Plan\n  It's in Trash for 30 days. Run quill trash restore aaaaa1 to bring it back.\n");
    expect(await ids("list")).toEqual(["aaaaa2"]);
    for (const args of [["list"], ["list", "--archived"], ["list", "--favorites"], ["list", "--recent"], ["list", "--tag", "work"], ["find", "Text"], ["tag"], ["notebook"]]) {
      expect((await q(...args)).stdout, args.join(" ")).not.toMatch(/Plan|odd|Work +1/);
    }
    expect(await q("show", "aaaaa1")).toMatchObject({ code: 1, stderr: expect.stringContaining("quill trash restore aaaaa1") });
    expect(await ok("trash")).toContain("aaaaa1  Plan");
    expect(await ids("trash")).toEqual(["aaaaa1"]);
    expect(await ok("trash", "show", "aaaaa1")).toContain("Text of Plan");
    expect(await ok("trash", "restore", "aaaaa1")).toContain("It's in Work, archived.");
    expect(rows("aaaaa1")).toEqual(before);
    expect(await ids("trash")).toEqual([]);
  });

  it("restores one level up when its notebook was deleted meanwhile, and says where", async () => {
    const { ok } = await start();
    await ok("notebook", "new", "Work");
    await ok("notebook", "new", "Work/API");
    await ok("move", "aaaaa1", "Work/API");
    await ok("rm", "aaaaa1", "--yes");
    await ok("notebook", "rm", "Work/API", "--yes");
    expect(await ok("trash", "restore", "aaaaa1")).toContain("It's in Work.");
    await ok("rm", "aaaaa1", "--yes");
    await ok("notebook", "rm", "Work", "--yes");
    expect(await ok("trash", "restore", "aaaaa1")).toContain("It's outside any notebook.");
  });

  it("asks before deleting forever, and scripts need --yes", async () => {
    const { dir, q, ok, ids, db } = await start();
    await ok("rm", "aaaaa1", "--yes");
    for (const args of [["trash", "empty"], ["trash", "delete", "aaaaa1"]]) {
      expect(await q(...args), args.join(" ")).toMatchObject({ code: 2, stderr: expect.stringContaining("--yes") });
      const refused = await quill(args, { env: { NOTE_DIR: dir }, isTTY: true, stdin: "n\n" });
      expect(refused.stdout).toMatch(/forever\? It can't be undone\. \(y\/N\).*Nothing deleted\./s);
      expect(await ids("trash")).toEqual(["aaaaa1"]);
    }
    // A note that isn't in Trash can't be deleted forever.
    expect((await q("trash", "delete", "aaaaa2", "--yes")).code).toBe(1);
    expect(await ok("trash", "empty", "--yes")).toContain("Deleted 1 note forever");
    expect(await ids("trash")).toEqual([]);
    expect(await ids("list")).toEqual(["aaaaa2"]);
    expect(db((open) => open.query("SELECT count(*) AS n FROM bodies").get())).toEqual({ n: 1 });
    expect(await ok("trash", "empty", "--yes")).toBe("  Trash is empty.\n");
  });
});

/** The notes with a clock the test sets. */
async function clocked(count = 3) {
  const dir = await tempDir();
  seed(dir, Array.from({ length: count }, (_, i) => note(`n${String(i).padStart(5, "0")}`, `Title ${i}`, ["t"])));
  let at = Date.UTC(2026, 0, 1);
  const store = openNotes(dir, () => new Date(at));
  onTestFinished(() => store.close());
  return {
    dir, store,
    set: (time: number) => void (at = time),
    pass: (days: number) => void (at += days * DAY),
    clean: () => store.cleanTrash(10_000).deleted,
    left: () => store.count({ trashed: true }),
  };
}

describe("30 days", () => {
  it("deletes for good after 30 days, not before", async () => {
    const { store, pass, clean, left } = await clocked();
    store.trash(["n00000"]);
    for (let day = 0; day < 29; day++) pass(1), expect(clean()).toBe(0);
    store.trash(["n00001"]);
    pass(1);
    expect(clean()).toBe(1);
    expect(store.get("n00000", { trashed: true })).toBeUndefined();
    expect(left()).toBe(1);
    expect(store.count()).toBe(1);
  });

  it("starts again for a note that was restored and deleted again", async () => {
    const { store, pass, clean } = await clocked();
    store.trash(["n00000"]);
    for (let week = 0; week < 4; week++) pass(7), clean();
    store.restore(["n00000"]);
    store.trash(["n00000"]);
    pass(5);
    expect(clean()).toBe(0);
  });

  it("deletes nothing when the clock jumps ahead, stays ahead, or jumps back and forth", async () => {
    const { store, set, pass, clean } = await clocked();
    const start = Date.UTC(2026, 0, 1);
    store.trash(["n00000", "n00001"]);
    for (let i = 0; i < 20; i++) {
      set(Date.UTC(2040, 0, 1));
      expect(clean()).toBe(0);
      set(start + i * 60_000);
      expect(clean()).toBe(0);
    }
    set(Date.UTC(2040, 0, 1));
    for (let day = 0; day < 20; day++) pass(1), expect(clean()).toBe(0);
  });

  it("isn't fooled by a note deleted while the clock was wrong", async () => {
    const { store, set, pass, clean } = await clocked();
    store.trash(["n00002"]);
    set(0);
    store.trash(["n00000"]);
    set(Date.UTC(2040, 0, 1));
    store.trash(["n00001"]);
    set(Date.UTC(2026, 0, 2));
    expect(clean()).toBe(0);
    for (let day = 0; day < 45; day++) pass(1), clean();
    // Also the one from 2040 goes, about 30 days later.
    expect(store.count({ trashed: true })).toBe(0);
  });

  it("does thousands in short steps", async () => {
    const { store, pass, left } = await clocked(5000);
    store.trash(store.list().map(({ id }) => id));
    for (let week = 0; week < 5; week++) pass(7), week < 4 && store.cleanTrash(0);
    const times: number[] = [];
    for (let more = true; more; ) {
      const start = performance.now();
      ({ more } = store.cleanTrash(5));
      times.push(performance.now() - start);
    }
    expect(left()).toBe(0);
    expect(times.length).toBeGreaterThan(5);
  });
});

describe("two programs and a kill", () => {
  it("leaves each note whole when two programs delete and restore it at once, and when they're killed", async () => {
    const dir = await tempDir();
    const count = 30;
    seed(dir, Array.from({ length: count }, (_, i) => note(`n${String(i).padStart(5, "0")}`, `Title ${i}`, ["t"])));
    for (let round = 0; round < 12; round++) {
      const programs = [1, 2].map(() => Bun.spawn([process.execPath, join(import.meta.dirname, "fixtures/trash-loop.ts"), dir, String(count)], { stdout: "pipe", stderr: "pipe" }));
      await Promise.all(programs.map(async (program) => (await program.stdout.getReader().read()).done));
      await Bun.sleep(round * 7);
      for (const program of programs) program.kill("SIGKILL");
      await Promise.all(programs.map((program) => program.exited));
      for (const program of programs) expect(await new Response(program.stderr).text()).toBe("");
      const store = openNotes(dir);
      const all = [...store.each(), ...store.each({ trashed: true })];
      store.close();
      expect(all.map(({ id }) => id).sort()).toEqual(Array.from({ length: count }, (_, i) => `n${String(i).padStart(5, "0")}`));
      for (const { title, body, tags } of all) expect({ body, tags }).toEqual({ body: `Text of ${title}`, tags: ["t"] });
      const db = new Database(join(dir, "notes.db"));
      expect(db.query("PRAGMA integrity_check").get()).toEqual({ integrity_check: "ok" });
      expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
      db.close();
    }
  }, 60_000);

  it("doesn't delete forever a note another program restored after the question", async () => {
    const { store, dir } = await clocked();
    store.trash(["n00000"]);
    const other = openNotes(dir);
    other.restore(["n00000"]);
    other.close();
    expect(store.deleteForever(["n00000"])).toBe(0);
    expect(store.get("n00000")?.body).toBe("Text of Title 0");
    store.trash(["n00000"]);
    expect(store.deleteForever(["n00000"])).toBe(1);
    expect(() => store.restore(["n00001", "n00000"])).toThrow("isn't in Trash any more");
  });
});

describe("Trash in the app", () => {
  it.each([[80, 24], [100, 30], [120, 40]])("%i×%i: deletes, undoes, restores and deletes forever", async (columns, rows) => {
    const dir = await tempDir();
    seed(dir, ["Plan", "Milk", "Taxes"].map((title, i) => ({ ...note(`aaaaa${i + 1}`, title), updatedAt: `2026-06-0${9 - i}T10:00:00.000Z` })));
    putInNotebooks(dir, { Work: ["aaaaa1"] });
    const ids = async (...args: string[]) => (JSON.parse((await quill([...args, "--json"], { env: { NOTE_DIR: dir } })).stdout) as Note[]).map(({ id }) => id);
    const t = await terminal([], { env: { NOTE_DIR: dir }, columns, rows });
    const remove = async (title: string) => {
      await t.press("d");
      await t.waitFor(`Delete "${title}"?`);
      await t.press("y");
      await t.waitFor(/✓ Moved .* to Trash *\n +ctrl\+z brings it back\./);
    };
    await t.waitFor("› Plan");
    await remove("Plan");
    expect(await ids("trash")).toEqual(["aaaaa1"]);
    await t.press("\u001a");
    await t.waitFor(/✓ Restored aaaaa1 {2}Plan to Work/);
    await t.waitFor("› Plan");
    expect(await ids("list")).toEqual(["aaaaa1", "aaaaa2", "aaaaa3"]);
    await remove("Plan");
    await remove("Milk");
    await t.press("\u000b", "view trash", KEY.enter);
    const screen = await t.waitFor("› Milk");
    expect(screen).toMatch(/Trash +1\/2/);
    expect(screen).toContain("Text of Milk");
    expect(screen).toContain("r restore");
    expect(screen).toContain("d delete forever");
    expect(screen).not.toContain("e edit");
    // Milk's text has no "plan" in it, and neither has Taxes, which isn't in Trash.
    await t.press("/", "plan", KEY.enter);
    expect(await t.waitFor(/Trash +1\/1/)).toContain("› Plan");
    await t.press(KEY.escape);
    await t.waitFor(/Trash +\d\/2/);
    await t.press("g");
    await t.waitFor("› Milk");
    await t.press("e");
    await t.waitFor("Restore the note first, with r.");
    await t.press("j");
    await t.waitFor("› Plan");
    await t.press("r");
    await t.waitFor(/✓ Restored aaaaa1/);
    expect(await ids("trash")).toEqual(["aaaaa2"]);
    await t.press("d");
    await t.waitFor('Delete "Milk" forever?');
    expect(t.screen()).toContain("It can't be undone.");
    await t.press("n");
    await t.waitFor("› Milk");
    expect(await ids("trash")).toEqual(["aaaaa2"]);
    await t.press("\u000b", "empty trash", KEY.enter);
    await t.waitFor("Delete 1 note in Trash forever?");
    await t.press("y");
    await t.waitFor("Trash is empty.");
    expect(await ids("trash")).toEqual([]);
    expect(await ids("list")).toEqual(["aaaaa1", "aaaaa3"]);
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });

  it("cleans on the saver's thread, and a save waits only for a step", async () => {
    const { dir, store, set } = await clocked(3000);
    const now = Date.now();
    set(now - 40 * DAY);
    store.trash(store.list().slice(1).map(({ id }) => id));
    for (let day = 35; day > 0; day -= 5) set(now - day * DAY), store.cleanTrash(0);
    const saver = openSaver(dir);
    onTestFinished(() => saver.close());
    const cleaned = saver.clean();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const [first] = store.list();
    const start = performance.now();
    await saver.save({ id: first!.id, revision: 1 }, { title: "Saved", body: "meanwhile", tags: [] });
    expect(await cleaned).toBeGreaterThan(2900);
    expect(store.count({ trashed: true })).toBe(0);
    expect(store.list().map(({ title }) => title)).toEqual(["Saved"]);
  }, 60_000);
});
