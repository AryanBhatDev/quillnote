import { Database } from "bun:sqlite";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tagCommand } from "../src/commands/tag.js";
import type { Context } from "../src/context.js";
import type { Note } from "../src/note.js";
import { type Notes, openNotes } from "../src/store/notes.js";
import { quill, seed, tempDir } from "./helpers.js";

const note = (id: string, title: string, day: number, tags: string[] = []): Note => {
  const at = `2026-06-${String(day).padStart(2, "0")}T10:00:00.000Z`;
  return { id, title, body: `Text of ${title}`, tags, createdAt: at, updatedAt: at };
};
const NOTES = [
  note("aaaaa1", "Plan", 5, ["work"]),
  note("aaaaa2", "Endpoints", 4, ["work/api", "work"]),
  note("aaaaa3", "Versions", 3, ["work/api/v2"]),
  note("aaaaa4", "Workshop", 2, ["workshop", "work-life"]),
  note("aaaaa5", "Milk", 1, ["home"]),
];

type Json = Note & { notebook: string | null; favorite: boolean; pinned: boolean; archivedAt: string | null };

/** A folder of notes, and quill run on it. */
async function start(notes: readonly Note[] = NOTES) {
  const dir = await tempDir();
  seed(dir, notes);
  const q = (...args: string[]) => quill(args, { env: { NOTE_DIR: dir } });
  const ok = async (...args: string[]) => {
    const result = await q(...args);
    expect(result, args.join(" ")).toMatchObject({ code: 0, stderr: "" });
    return result.stdout;
  };
  const json = async (...args: string[]): Promise<Json[]> => JSON.parse(await ok("list", "--json", ...args));
  const titles = async (...args: string[]) => (await json(...args)).map((n) => n.title);
  return { dir, q, ok, json, titles };
}

describe("tags", () => {
  it("filters by a tag and everything under it, and nothing that only starts the same", async () => {
    const { titles, ok } = await start();
    expect(await titles("--tag", "work")).toEqual(["Plan", "Endpoints", "Versions"]);
    expect(await titles("--tag", "Work/API")).toEqual(["Endpoints", "Versions"]);
    expect(await titles("--tag", "work/api/")).toEqual(["Endpoints", "Versions"]);
    expect(await titles("--tag", "#work/api")).toEqual(["Endpoints", "Versions"]);
    expect(await titles("--tag", "wor")).toEqual([]);
    expect(await ok("list", "--tag", "work/api")).toContain("Versions");
  });

  it("keeps 0.2's tags as they were written, however odd, and finds them", async () => {
    const odd = ["#urgent", "a//b", "/x", "trailing/", "two words", "日本/東京", "100%_done"];
    const { json, titles } = await start(odd.map((tag, i) => note(`bbbbb${i}`, `Note ${i}`, i + 1, [tag])));
    expect((await json()).flatMap((n) => n.tags).sort()).toEqual([...odd].sort());
    for (const [i, tag] of odd.entries()) expect(await titles("--tag", tag), tag).toEqual([`Note ${i}`]);
  });

  it("counts each note once under a parent, and shows parents no note has itself", async () => {
    const { ok, q } = await start([...NOTES, note("aaaaa6", "Tokyo", 6, ["trips/japan/tokyo", "trips/japan"])]);
    expect(JSON.parse(await ok("tag", "--json"))).toEqual([
      { tag: "home", notes: 1 },
      { tag: "trips", notes: 1 },
      { tag: "trips/japan", notes: 1 },
      { tag: "trips/japan/tokyo", notes: 1 },
      { tag: "work", notes: 3 },
      { tag: "work/api", notes: 2 },
      { tag: "work/api/v2", notes: 1 },
      { tag: "work-life", notes: 1 },
      { tag: "workshop", notes: 1 },
    ]);
    await q("archive", "aaaaa3");
    expect(JSON.parse(await ok("tag", "--json")).find((t: { tag: string }) => t.tag === "work").notes).toBe(2);
  });

  it("adds tags to a note and takes them off", async () => {
    const { ok, json, q } = await start();
    await ok("tag", "aaaaa5", "errands,Work/Shop");
    expect((await json("--tag", "work/shop"))[0]).toMatchObject({ id: "aaaaa5", tags: ["home", "errands", "work/shop"], body: "Text of Milk" });
    await ok("tag", "aaaaa5", "home", "--remove");
    expect((await json("--tag", "errands"))[0]!.tags).toEqual(["errands", "work/shop"]);
    const missing = await q("tag", "aaaaa5", "home", "--remove");
    expect(missing.stdout).toContain("nothing changed");
    // A tag no note has any more is gone.
    expect(await ok("tag")).not.toContain("home");
  });
});

describe("notebooks", () => {
  it("creates, renames, moves and lists them", async () => {
    const { ok } = await start();
    await ok("notebook", "new", "Work");
    await ok("notebook", "new", "work/API");
    await ok("notebook", "new", "Archive of 2025");
    await ok("move", "aaaaa1", "Work");
    await ok("move", "aaaaa2", "work/api");
    expect(JSON.parse(await ok("notebook", "--json"))).toEqual([
      { notebook: "Archive of 2025", notes: 0 },
      { notebook: "Work", notes: 2 },
      { notebook: "Work/API", notes: 1 },
    ]);
    await ok("notebook", "rename", "work/api", "Endpoints");
    await ok("notebook", "move", "Work", "Archive of 2025");
    expect(JSON.parse(await ok("notebook", "--json")).map((n: { notebook: string }) => n.notebook)).toEqual([
      "Archive of 2025", "Archive of 2025/Work", "Archive of 2025/Work/Endpoints",
    ]);
    await ok("notebook", "move", "Archive of 2025/Work", "/");
    expect(await ok("notebook")).toMatch(/Work +2\n +Endpoints +1\n/);
  });

  it("shows a notebook's notes with those of the notebooks inside it", async () => {
    const { ok, titles, json } = await start();
    for (const path of ["Work", "Work/API"]) await ok("notebook", "new", path);
    await ok("move", "aaaaa1", "Work");
    await ok("move", "aaaaa3", "Work/API");
    expect(await titles("--notebook", "Work")).toEqual(["Plan", "Versions"]);
    expect(await titles("--notebook", "Work/API")).toEqual(["Versions"]);
    expect(await titles("--notebook", "Work", "--tag", "work/api")).toEqual(["Versions"]);
    expect((await json("--notebook", "Work")).map((n) => n.notebook)).toEqual(["Work", "Work/API"]);
    await ok("move", "aaaaa3", "/");
    expect((await json()).find((n) => n.id === "aaaaa3")!.notebook).toBe(null);
  });

  it("moves a note without changing its id, times, revision, links or history", async () => {
    const { dir, ok, json } = await start();
    const before = (await json()).find((n) => n.id === "aaaaa1")!;
    const db = new Database(join(dir, "notes.db"));
    db.run("INSERT INTO links (source_seq, position, title, target_seq) SELECT a.seq, 0, 'Plan', b.seq FROM notes a, notes b WHERE a.id = 'aaaaa2' AND b.id = 'aaaaa1'");
    db.run("INSERT INTO revisions (note_seq, revision, title, body, tags, saved_at) SELECT seq, 1, 'Old plan', 'Old', '[]', updated_at FROM notes WHERE id = 'aaaaa1'");
    const rest = () => [db.query("SELECT * FROM links").all(), db.query("SELECT * FROM revisions").all(), db.query("SELECT seq, revision FROM notes WHERE id = 'aaaaa1'").all()];
    const kept = rest();
    await ok("notebook", "new", "Work");
    await ok("move", "aaaaa1", "Work");
    expect((await json()).find((n) => n.id === "aaaaa1")).toEqual({ ...before, notebook: "Work" });
    expect(rest()).toEqual(kept);
    db.close();
  });

  it("moves what a deleted notebook holds one level up, and says so before and after", async () => {
    const { dir, ok, q, json } = await start();
    for (const path of ["Work", "Work/Old", "Work/Old/Notes", "Work/Notes"]) await ok("notebook", "new", path);
    await ok("move", "aaaaa1", "Work/Old");
    await ok("move", "aaaaa2", "Work/Old/Notes");
    await ok("move", "aaaaa3", "Work/Notes");
    await ok("move", "aaaaa4", "Work/Old");
    await ok("archive", "aaaaa4");

    const refused = await q("notebook", "rm", "Work/Old");
    expect(refused).toMatchObject({ code: 2, stdout: "" });
    expect(refused.stderr).toContain("2 notes and 1 notebook");
    const asked = await quill(["notebook", "rm", "Work/Old"], { env: { NOTE_DIR: dir }, isTTY: true, stdin: "n\n" });
    expect(asked.stdout).toContain("move to Work");
    expect(asked.stdout).toContain("Nothing deleted.");

    const done = await ok("notebook", "rm", "Work/Old", "--yes");
    expect(done).toContain("2 notes and 1 notebook moved to Work");
    // The name was taken there, so both are kept, and told apart.
    expect(done).toContain('"Notes" is now "Notes 2"');
    expect(Object.fromEntries((await json()).map((n) => [n.id, n.notebook]))).toEqual({
      aaaaa1: "Work", aaaaa2: "Work/Notes 2", aaaaa3: "Work/Notes", aaaaa4: "Work", aaaaa5: null,
    });
    await ok("notebook", "rm", "Work", "--yes");
    expect((await json()).map((n) => n.notebook)).toEqual([null, "Notes 2", "Notes", null, null]);
  });

  it("takes a trashed note along, so it can still be restored", async () => {
    const { dir, ok } = await start();
    await ok("notebook", "new", "Work");
    await ok("move", "aaaaa1", "Work");
    const db = new Database(join(dir, "notes.db"));
    db.run("UPDATE notes SET trashed_at = '2026-06-06T00:00:00.000Z' WHERE id = 'aaaaa1'");
    expect(await ok("notebook", "rm", "Work", "--yes")).toContain("Deleted");
    expect(db.query("SELECT notebook_seq FROM notes WHERE id = 'aaaaa1'").get()).toEqual({ notebook_seq: null });
    db.close();
  });

  it("refuses a move that would put a notebook inside itself, or two of one name together", async () => {
    const { ok, q } = await start([]);
    for (const path of ["A", "A/B", "A/B/C", "C"]) await ok("notebook", "new", path);
    for (const to of ["A", "A/B", "A/B/C"]) {
      const result = await q("notebook", "move", "A", to);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain("inside itself");
    }
    expect((await q("notebook", "move", "C", "A/B")).stderr).toContain('already has a notebook called "C"');
    expect((await q("notebook", "new", "A/B")).stderr).toContain('already has a notebook called "B"');
    expect((await q("notebook", "rename", "C", "A")).stderr).toContain('already a notebook called "A"');
  });

  it("can't be tied into a loop by two programs that both move notebooks", async () => {
    const { dir, ok } = await start([]);
    await ok("notebook", "new", "A");
    await ok("notebook", "new", "B");
    const one = openNotes(dir);
    const two = openNotes(dir);
    // Both have seen A and B side by side before either moves anything.
    const [a, b] = one.notebooks();
    two.notebooks();
    one.moveNotebook(a!.seq, b!.seq);
    expect(() => two.moveNotebook(b!.seq, a!.seq)).toThrow("inside itself");
    expect(two.notebooks().map((n) => n.path)).toEqual(["B", "B/A"]);
    one.removeNotebook(b!.seq);
    expect(() => two.moveNotebook(a!.seq, b!.seq)).toThrow("isn't there any more");
    one.close();
    two.close();
  });

  it("tells apart names that differ only in case, and copes with long, wide and deep ones", async () => {
    const { ok, q } = await start();
    for (const name of ["Ideas", "ideas", "日本語のノート", "👩‍👩‍👧 Family", "Cafe\u0301", "x".repeat(100)]) await ok("notebook", "new", name);
    await ok("move", "aaaaa1", "ideas");
    await ok("move", "aaaaa2", "Ideas");
    expect((await q("move", "aaaaa3", "IDEAS")).stderr).toContain("Ideas");
    await ok("move", "aaaaa3", "Caf\u00e9");
    expect((await q("notebook", "new", "Caf\u00e9")).code).toBe(1);
    expect((await q("notebook", "new", "x".repeat(101))).stderr).toContain("the limit is 100");
    for (const bad of ["", "  ", "a//b", "a\nb"]) expect((await q("notebook", "new", bad)).code, JSON.stringify(bad)).toBeGreaterThan(0);
    let path = "deep";
    await ok("notebook", "new", path);
    for (let i = 0; i < 60; i++) await ok("notebook", "new", (path += "/d"));
    await ok("move", "aaaaa5", path);
    expect(JSON.parse(await ok("list", "--json", "--notebook", "deep"))[0].notebook).toBe(path);
    for (const line of (await ok("notebook")).split("\n")) expect(line.length).toBeLessThan(120);
  });

  it("says which notebook is missing, and saves nothing in the wrong place", async () => {
    const { q, ok, json } = await start();
    await ok("notebook", "new", "Work");
    expect((await q("move", "aaaaa1", "Wrok")).stderr).toContain("quill notebook new");
    expect((await q("new", "Lost?", "--notebook", "Wrok")).code).toBe(1);
    expect(await json()).toHaveLength(5);
    await ok("new", "Found", "--notebook", "work");
    expect((await json("--notebook", "Work"))[0]!.title).toBe("Found");
  });

  it("keeps a copy made by a save conflict beside the original", async () => {
    const { dir, ok } = await start();
    await ok("notebook", "new", "Work");
    await ok("move", "aaaaa1", "Work");
    const store = openNotes(dir);
    const changes = { title: "Plan", body: "Mine", tags: ["work"] };
    store.update("aaaaa1", 1, { ...changes, body: "Theirs" });
    const { note: copy, conflict } = store.update("aaaaa1", 1, changes)!;
    expect(conflict).toBe(true);
    expect(store.get(copy.id)!.notebook?.path).toBe("Work");
    store.close();
  });
});

describe("favorites, pins, archive and recent", () => {
  it("marks notes and lists them by mark", async () => {
    const { ok, titles, json } = await start();
    await ok("favorite", "aaaaa1");
    await ok("favorite", "aaaaa5");
    await ok("pin", "aaaaa5");
    expect(await titles("--favorites")).toEqual(["Plan", "Milk"]);
    expect(await titles("--pinned")).toEqual(["Milk"]);
    expect((await json("--pinned"))[0]).toMatchObject({ favorite: true, pinned: true, archivedAt: null, updatedAt: "2026-06-01T10:00:00.000Z" });
    await ok("favorite", "aaaaa1", "--undo");
    await ok("pin", "aaaaa5", "--undo");
    expect(await titles("--favorites")).toEqual(["Milk"]);
    expect(await titles("--pinned")).toEqual([]);
    // Scripts read the first note as the latest, whatever is pinned.
    expect((await titles())[0]).toBe("Plan");
  });

  it("leaves archived notes out of the list and says so, but keeps them in JSON copies and search", async () => {
    const { ok, titles, json } = await start();
    await ok("archive", "aaaaa1");
    const list = await ok("list");
    expect(list).not.toContain("Plan");
    expect(list).toContain("1 archived note isn't shown");
    expect(await ok("list", "--archived")).toContain("Plan");
    expect(await titles("--archived")).toEqual(["Plan"]);
    expect(await titles()).toContain("Plan");
    expect(await ok("find", "Text of Plan")).toContain("aaaaa1");
    expect((await json("--archived"))[0]!.archivedAt).toMatch(/^\d{4}-/);
    await ok("archive", "aaaaa1", "--undo");
    expect(await ok("list")).toContain("Plan");
  });

  it("lists the 20 notes edited last as recent", async () => {
    const { titles } = await start(Array.from({ length: 25 }, (_, i) => note(`ccccc${i.toString(36)}`, `Note ${i}`, i + 1)));
    const recent = await titles("--recent");
    expect([recent.length, recent[0], recent.at(-1)]).toEqual([20, "Note 24", "Note 5"]);
  });
});

it("counts are right with 10,000 notes, 4,000 tags and 200 notebooks", async () => {
  // Note i has the tag gA/tB, where A is i % 40 and B is i % 4000, so each tag has 2 or 3 notes and each parent 250.
  const notes = Array.from({ length: 10_000 }, (_, i) => note(i.toString(36).padStart(6, "0"), `Note ${i}`, 1, [`g${i % 40}/t${i % 4000}`, `g${i % 40}`]));
  const { dir, ok } = await start(notes);
  const store = openNotes(dir);
  for (let top = 0; top < 10; top++) {
    const parent = store.createNotebook(`Top ${top}`, null);
    for (let child = 0; child < 19; child++) {
      const seq = store.createNotebook(`Child ${child}`, parent);
      store.moveNotes(notes.slice((top * 19 + child) * 50, (top * 19 + child + 1) * 50).map((n) => n.id), seq);
    }
  }
  // The first 100 notes are all of Top 0/Child 0 and Child 1. Three of them are in each of g0 to g19, two in each of the rest.
  store.mark(notes.slice(0, 100).map((n) => n.id), { archived: true });
  store.close();

  const tags = new Map(JSON.parse(await ok("tag", "--json")).map((t: { tag: string; notes: number }) => [t.tag, t.notes]));
  expect(tags.size).toBe(4040);
  expect([tags.get("g0"), tags.get("g39"), tags.get("g0/t0"), tags.get("g39/t3999")]).toEqual([247, 248, 2, 2]);
  const books = new Map(JSON.parse(await ok("notebook", "--json")).map((n: { notebook: string; notes: number }) => [n.notebook, n.notes]));
  expect(books.size).toBe(200);
  expect([books.get("Top 0"), books.get("Top 0/Child 1"), books.get("Top 0/Child 2"), books.get("Top 9")]).toEqual([850, 0, 50, 950]);
});

it("quill tag puts its tags on a copy when another program saves in between", async () => {
  const dir = await tempDir();
  seed(dir, [{ id: "k3f9a2", title: "Groceries", body: "milk", tags: ["home"], createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }]);
  const store = openNotes(dir);
  const other = openNotes(dir);
  const lines: string[] = [];
  const slow = { ...store, update: (...args: Parameters<Notes["update"]>) => {
    const now = other.get("k3f9a2")!;
    other.update(now.id, now.revision, { title: now.title, body: "milk and eggs", tags: now.tags });
    return store.update(...args);
  } };
  const stdout = { line: (text: string) => lines.push(text), success: (text: string) => lines.push(text) };
  expect(await tagCommand.run({ store: async () => slow, stdout } as unknown as Context, ["k3f9a2", "later"])).toBe(0);
  const notes = store.list().map(({ id }) => store.get(id)!);
  store.close();
  other.close();
  expect(notes).toHaveLength(2);
  expect(notes.find(({ id }) => id === "k3f9a2")).toMatchObject({ body: "milk and eggs", tags: ["home"] });
  const copy = notes.find(({ id }) => id !== "k3f9a2")!;
  expect(copy).toMatchObject({ body: "milk", tags: ["home", "later"] });
  expect(lines.join("\n")).toContain(`${copy.id} is a copy with these tags`);
});
