import { Database } from "bun:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { noteAt, writeCollection } from "../src/collection.ts";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "quill-bench-test-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const sha = async (path: string) => createHash("sha256").update(await readFile(path)).digest("hex");

describe("writeCollection", () => {
  it("writes the same bytes every time", async () => {
    await writeCollection(join(dir, "a"), 500, "json");
    await writeCollection(join(dir, "b"), 500, "json");
    expect(await sha(join(dir, "a/notes.json"))).toBe(await sha(join(dir, "b/notes.json")));
  });

  it("never changes between versions, so results stay comparable", async () => {
    await writeCollection(join(dir, "pinned"), 500, "json");
    expect(await sha(join(dir, "pinned/notes.json"))).toBe("8b997f640ee483044cb2429f318c80495022aff1ca144447665f47d27e0156fb");
  });

  it("writes the same notes to SQLite, readable as a 0.2 database", async () => {
    const json = await writeCollection(join(dir, "c"), 500, "json");
    const path = await writeCollection(join(dir, "c"), 500, "sqlite");
    const db = new Database(path, { readonly: true });
    const rows = db.query("SELECT * FROM notes ORDER BY updated_at DESC, rowid ASC").all() as Record<string, string>[];
    db.close();
    const { notes } = JSON.parse(await readFile(json, "utf8")) as { notes: Record<string, unknown>[] };
    expect(rows.map((r) => ({ id: r.id, title: r.title, body: r.body, tags: JSON.parse(r.tags!), createdAt: r.created_at, updatedAt: r.updated_at }))).toEqual(notes as never);
    expect(new Set(rows.map((r) => r.id)).size).toBe(500);
  });
});

describe("the notes in a collection", () => {
  const count = 500;
  const all = Array.from({ length: count }, (_, i) => noteAt(i, count));

  it("puts the rare word in three bodies and no title", () => {
    expect(all.filter((n) => n.body.includes("zephyrine")).map((n) => Number(n.title.slice(-5)))).toEqual([50, 250, 450]);
    expect(all.filter((n) => n.title.includes("zephyrine"))).toEqual([]);
  });

  it("marks each body with text no other note has", () => {
    expect(all.filter((n) => n.body.includes("Ref-00042")).map((n) => n.title.slice(-5))).toEqual(["00042"]);
  });

  it("ends with a note of about 100 KB", () => {
    expect(all[499]!.body.length).toBeGreaterThan(100_000);
    expect(all[499]!.body.length).toBeLessThan(101_000);
  });
});
