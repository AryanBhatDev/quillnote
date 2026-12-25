import { closeSync, openSync, writeSync } from "node:fs";
import { chmod, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { Note } from "../src/note.js";
import { openDatabase, transaction } from "../src/store/open.js";
import { generationOf, rebuild } from "../src/store/search.js";
import { type Filter, openNotes } from "../src/store/notes.js";
import { SEARCH_MADE_BY, searchNames } from "../src/store/schema.js";
import type { Range } from "../src/store/search-text.js";
import { openSearcher, type Results } from "../src/store/searcher.js";
import { quill, seed, tempDir } from "./helpers.js";

let made = 0;
/** Notes made later in a test are older. */
const note = (title: string, body = "", tags: string[] = []): Note => {
  const time = new Date(Date.UTC(2026, 5, 1) - made++ * 60_000).toISOString();
  return { id: made.toString(36).padStart(6, "0"), title, body, tags, createdAt: time, updatedAt: time };
};

async function withNotes(...notes: Note[]) {
  const dir = await tempDir();
  seed(dir, notes);
  const store = openNotes(dir);
  return { dir, store, titles: (query: string) => store.search(query).map((hit) => hit.note.title) };
}
const marked = (text: string, ranges: Range[]) => ranges.map(([start, end]) => text.slice(start, end));

describe("ranked search", () => {
  it("matches whole words and beginnings in any order, but not the middle of a word in the text", async () => {
    const { titles } = await withNotes(note("One", "Buy oat milk tomorrow"), note("Two", "buttermilk pancakes"), note("Three", "milkshake"));
    expect(titles("milk")).toEqual(expect.arrayContaining(["One", "Three"]));
    expect(titles("milk")).toHaveLength(2);
    expect(titles("tom oat")).toEqual(["One"]);
    expect(titles('"oat milk"')).toEqual(["One"]);
    expect(titles('"milk oat"')).toEqual([]);
    expect(titles("  ")).toEqual([]);
  });

  it("puts the exact title first, then titles, tags, text, and near spellings last", async () => {
    const { store } = await withNotes(
      note("Gardner"), note("Shopping", "the garden centre"), note("Untitled", "", ["garden"]), note("Garden plans"), note("Garden"),
    );
    expect(store.search("garden").map((h) => [h.note.title, h.match])).toEqual([
      ["Garden", "text"], ["Garden plans", "text"], ["Untitled", "text"], ["Shopping", "text"], ["Gardner", "near"],
    ]);
    expect(store.search("garden")[2]!.tags).toEqual(["garden"]);
  });

  it("ranks a note that is about the word above one that mentions it, and lists very common words newest first", async () => {
    const long = "filler ".repeat(300);
    const { titles } = await withNotes(
      note("Mentions", `${long} kiln ${long}`), note("About", "kiln kiln kiln"),
      ...Array.from({ length: 600 }, (_, i) => note(`N${i}`, i % 2 ? "common" : "common common common")),
    );
    expect(titles("kiln")).toEqual(["About", "Mentions"]);
    expect(titles("common").slice(0, 3)).toEqual(["N0", "N1", "N2"]);
  });

  it("finds terms split between tags, title and text", async () => {
    const { titles } = await withNotes(note("Lisbon", "book flights", ["travel/europe"]), note("Porto", "book", ["food"]));
    expect(titles("europe flights")).toEqual(["Lisbon"]);
    expect(titles("lisbon travel book")).toEqual(["Lisbon"]);
  });

  it.each(["grcries", "grocreies", "grocceries", "groseries", "ocerie"])("finds Groceries when someone types %s", async (typed) => {
    const { store } = await withNotes(note("Weekly Groceries"), note("Greece"), note("Meeting"));
    const hits = store.search(typed);
    expect(hits.map((h) => h.note.title)).toEqual(["Weekly Groceries"]);
    expect(marked(hits[0]!.note.title, hits[0]!.title)).toEqual(["Groceries"]);
  });

  it.each([
    ["cafe", "Un café noir", "café"], ["CAFÉ", "a cafe", "cafe"], ["cafe", "un cafe\u0301 noir", "cafe\u0301"],
    ["strasse", "Die Straße dort", "Straße"], ["タワー", "東京タワーに行く", "タワー"], ["东京", "我住在东京都", "东京"],
    ["국어", "한국어를 배운다", "국어"], ["abc", "ＡＢＣ社", "ＡＢＣ"], ["🍰", "cake🍰time", "🍰"], ["👩‍💻", "a 👩‍💻 b", "👩‍💻"], ["日記", "𠮷野の日記", "日記"],
    ["𠮷", "𠮷野の日記", "𠮷"], ["foo_bar()", "call foo_bar() now", "foo_bar"], ["foo-b", "x foo-bar", "foo-b"], ["हिन्दी", "यह हिन्दी है", "हिन्दी"],
    ["שלום", "אמר שָׁלוֹם לך", "שָׁלוֹם"], ["€", "costs 5€", "€"], ["don't", "I don't know", "don't"], ["ไทย", "ภาษาไทยง่าย", "ไทย"],
  ])("finds %s in “%s” and marks it", async (typed, body, expected) => {
    const { store } = await withNotes(note("A", body), note("B", "something else"));
    const hits = store.search(typed);
    expect(hits.map((h) => h.note.title)).toEqual(["A"]);
    expect(marked(hits[0]!.excerpt.text, hits[0]!.excerpt.matches)).toEqual([expected]);
  });

  it("takes any text without an error, and never reads it as FTS5 syntax", async () => {
    const { store, titles } = await withNotes(note("A", "alpha beta near"), note("C++ -> *"));
    const odd = ['"', '""', '"alpha', "'", "*", "alpha*", "(", ")", "()", "alpha AND", "AND", "OR", "NOT alpha", "NEAR(alpha beta, 2)", "title:alpha", "{title}: a",
      "^alpha", "-alpha", "+", ":", ";--", "\\", "%", "_", "\0", "a\0b", "\ud83c", "\udf70x", "\u200b", "\u0301", "\ue000", "${}", "“alpha", "x".repeat(100_000), "a ".repeat(50_000), "\n\t", "＂", "[[", "#"];
    for (const text of odd) {
      expect(() => store.search(text), JSON.stringify(text.slice(0, 20))).not.toThrow();
      expect(() => [...store.containing(text)], JSON.stringify(text.slice(0, 20))).not.toThrow();
    }
    expect(titles('"alpha')).toEqual(["A"]);
    expect(titles("alpha OR")).toEqual([]);
    expect(titles("->")).toEqual(["C++ -> *"]);
  });

  it("shows the part of a long text where the terms are together, on one line", async () => {
    const body = `alpha ${"padding words ".repeat(3_000)}\n\nthe alpha\nand   beta part 👩‍👩‍👧 ${"more text ".repeat(50)}`;
    const { store } = await withNotes(note("A", body));
    const { text, matches } = store.search("beta alpha")[0]!.excerpt;
    expect(marked(text, matches)).toEqual(["alpha", "beta"]);
    expect(text).toMatch(/^….*the alpha and beta part 👩‍👩‍👧 .*…$/u);
    expect(text.length).toBeLessThanOrEqual(125);
  });

  it("follows edits, deletes and another program's changes", async () => {
    const { dir, store, titles } = await withNotes(note("Alpha", "first words"), note("Beta", "other"));
    const [alpha, beta] = store.list();
    store.update(alpha!.id, 1, { title: "Gamma", body: "first thing", tags: [] });
    expect([titles("words"), titles("alpha"), titles("thing"), titles("gamam")]).toEqual([[], [], ["Gamma"], ["Gamma"]]);
    const other = openNotes(dir);
    other.trash([beta!.id]);
    other.deleteForever([beta!.id]);
    other.create({ title: "Dalmatian" });
    other.close();
    expect([titles("other"), titles("dalmation")]).toEqual([[], ["Dalmatian"]]);
  });

  it("leaves out notes in Trash, and finds them again once they're restored, also by a near spelling", async () => {
    const { store, titles } = await withNotes(note("Dalmatian", "spots"), note("Beta", "other"));
    const id = store.list().find(({ title }) => title === "Dalmatian")!.id;
    const found = () => [titles("spots"), titles("dalmation"), [...store.containing("spot")].map(({ title }) => title)];
    const all = [["Dalmatian"], ["Dalmatian"], ["Dalmatian"]];
    expect(found()).toEqual(all);
    store.trash([id]);
    expect(found()).toEqual([[], [], []]);
    const inTrash = (query: string) => store.search(query, 10, { trashed: true }).map(({ note }) => note.title);
    expect(["spots", "dalmation", "Dalmatian", "other", "beta"].map(inTrash)).toEqual([["Dalmatian"], ["Dalmatian"], ["Dalmatian"], [], []]);
    store.restore([id]);
    expect(inTrash("spots")).toEqual([]);
    expect(found()).toEqual(all);
  });
});

describe("the index", () => {
  it("is the same as one made again, whatever was created, edited, deleted, imported or in conflict", async () => {
    let state = 11;
    const random = (n: number) => (state = (state * 48_271) % 2_147_483_647) % n;
    // Half an emoji is stored as U+FFFD, so the index must have that too.
    const bits = ["alpha", "beta", "al", "É", "e\u0301", " ", " ", "\n", "京", "東京", "か\u3099", "한", "ᆫ", "🍰", "👩‍💻", "ß", "½", "ि", "\u200d", "\ue000", "\ud83c", "\udc00", "\0", "x".repeat(60)];
    const text = (n: number) => Array.from({ length: n }, () => bits[random(bits.length)]).join("");
    const { dir, store } = await withNotes();
    const other = openNotes(dir);
    for (let i = 0; i < 500; i++) {
      const one = random(2) ? store : other;
      const list = one.list();
      const input = { title: `t${text(random(4))}`, body: text(random(40)), tags: [] };
      const picked = list[random(Math.max(1, list.length))];
      const kind = random(10);
      if (kind < 3 || !picked) one.create(input);
      else if (kind < 6) one.update(picked.id, one.get(picked.id)!.revision, input);
      else if (kind < 8) {
        one.trash([picked.id]);
        const next = random(3);
        if (next === 0) one.restore([picked.id]);
        else if (next === 1) one.deleteForever([picked.id]);
      }
      else if (kind < 9) expect(one.update(picked.id, 0, input)?.conflict).toBe(true);
      else one.import([note(input.title, input.body), note("Imported", text(9))]);
    }
    expect([store.notice(), other.notice()]).toEqual([undefined, undefined]);
    store.close();
    other.close();
    const db = openDatabase(dir, false)!;
    const terms = () => {
      const { search } = searchNames(generationOf(db));
      db.exec(`CREATE VIRTUAL TABLE temp.${search}_terms USING fts5vocab(main, ${search}, instance)`);
      return db.all<object>(`SELECT * FROM temp.${search}_terms ORDER BY term, doc, col, offset`).map((term) => JSON.stringify(term));
    };
    const kept = terms();
    transaction(db, () => rebuild(db));
    const again = terms();
    db.close();
    expect(kept.length).toBeGreaterThan(100);
    expect(kept.length).toBe(again.length);
    expect(kept.findIndex((term, i) => term !== again[i])).toBe(-1);
  }, 60_000);
});

describe("quill find", () => {
  /** What 0.2 did: every note, one by one. */
  const asIn02 = (notes: Note[], text: string) =>
    notes.filter((n) => [n.title, n.body, ...n.tags].some((f) => f.toLowerCase().includes(text.toLowerCase()))).map((n) => n.id);

  it("finds exactly what 0.2 found, whatever the text", async () => {
    let state = 7;
    const random = (n: number) => (state = (state * 48_271) % 2_147_483_647) % n;
    const bits = ["a", "b", "ab", "A", "é", "e", "e\u0301", "É", " ", " ", "\n", "-", "_", ".", "(", "\"", "京", "都", "カ", "が", "か\u3099", "한", "하", "ᆫ", "국", "🍰", "👩‍💻", "👩", "İ", "i", "ı", "ß", "ss", "Σ", "ς", "σ",
      "ﬁ", "f", "½", "1", "2", "Ａ", "्", "ह", "ि", "ไ", "ท", "\u200d", "\ufe0f", "☕", "€", "→", "ﾊﾟ", "𝐇", "h", "𠮷", "ش", "َ", "’", "—", "0", "K", "\ue000", "Ǆ", "æ", "\ud83c"];
    const text = (n: number) => Array.from({ length: n }, () => bits[random(bits.length)]).join("");
    const notes = Array.from({ length: 300 }, () => note(text(1 + random(6)), text(random(40)), random(4) ? [] : [text(3)]));
    const dir = await tempDir();
    seed(dir, notes);
    const store = openNotes(dir);
    // As stored: SQLite can't keep half an emoji.
    const kept = [...store.each()];
    for (let i = 0; i < 4_000; i++) {
      const from = notes[random(notes.length)]!;
      const start = random(from.body.length + 1);
      const query = (i % 4 ? from.body.slice(start, start + 1 + random(5)) : text(1 + random(3))).trim();
      if (!query) continue;
      expect([...store.containing(query)].map((n) => n.id), JSON.stringify(query)).toEqual(asIn02(kept, query));
    }
    store.close();
  }, 90_000);
});

describe("quill find --ranked", () => {
  it("prints the best matches with the text around them, and near spellings", async () => {
    const { dir } = await withNotes(note("Shopping", "oat milk\nand eggs"), note("Milk run"));
    const env = { NOTE_DIR: dir };
    const { code, stdout } = await quill(["find", "--ranked", "milk"], { env });
    expect(code).toBe(0);
    expect(stdout).toMatch(/^  \w{6}  Milk run  .*\n  \w{6}  Shopping  .*\n          oat milk and eggs\n$/);
    const typo = await quill(["find", "--ranked", "shoping", "--json"], { env });
    expect(JSON.parse(typo.stdout)).toEqual([expect.objectContaining({ title: "Shopping", match: "near", excerpt: "oat milk and eggs" })]);
    expect((await quill(["find", "--ranked", "zebra"], { env })).stdout).toBe('  Nothing matches "zebra".\n  Try fewer words, or run quill list.\n');
  });
});

/** Writes nonsense over every page of the index in the file. */
async function damage(dir: string) {
  const db = openDatabase(dir, false)!;
  const { page_size } = db.get<{ page_size: number }>("PRAGMA page_size")!;
  const roots = db.all<{ rootpage: number }>("SELECT rootpage FROM sqlite_schema WHERE name GLOB 'search*_*' AND name NOT LIKE '%state' AND rootpage > 0 ORDER BY name");
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  db.close();
  const file = openSync(join(dir, "notes.db"), "r+");
  for (const { rootpage } of roots) writeSync(file, Buffer.alloc(page_size, 0xa5), 0, page_size, (rootpage - 1) * page_size);
  closeSync(file);
}
const REBUILT = "The search index was damaged, so quill made it again from your notes. The notes are fine.";

describe("a damaged search index", () => {
  it("doesn't stop a save, which makes the index again", async () => {
    const { dir, store } = await withNotes(note("Alpha", "first words"), note("Beta", "second words"));
    store.close();
    await damage(dir);
    const after = openNotes(dir);
    expect(after.list()).toHaveLength(2);
    const saved = after.create({ title: "Gamma", body: "third words" });
    expect(after.notice()).toBe(REBUILT);
    expect(after.notice()).toBeUndefined();
    expect(after.get(saved.id)?.body).toBe("third words");
    expect(after.search("words")).toHaveLength(3);
    expect(after.list()).toHaveLength(3);
    after.close();
  });

  it("that can't be made again leaves notes readable and exact search working", async () => {
    const { dir, store } = await withNotes(note("Alpha", "first words"), note("Beta", "second"));
    store.close();
    await damage(dir);
    await chmod(join(dir, "notes.db"), 0o444);
    await chmod(dir, 0o555);
    try {
      const env = { NOTE_DIR: dir };
      expect((await quill(["list"], { env })).stdout).toContain("Alpha");
      const exact = await quill(["find", "irst", "--json"], { env });
      expect([exact.code, JSON.parse(exact.stdout).length]).toEqual([0, 1]);
      expect(exact.stderr).toContain("is damaged and couldn't be made again");
      const ranked = await quill(["find", "--ranked", "first"], { env });
      expect([ranked.code, ranked.stdout]).toEqual([1, ""]);
      expect(ranked.stderr).toContain("Your notes are fine");
    } finally {
      await chmod(dir, 0o755);
    }
  });

  it("is made again by a search, and says so without spoiling the output", async () => {
    const { dir, store } = await withNotes(note("Alpha", "first words"), note("Beta", "second"));
    store.close();
    await damage(dir);
    const env = { NOTE_DIR: dir };
    const first = await quill(["find", "irst", "--json"], { env });
    expect([first.code, JSON.parse(first.stdout).length, first.stderr]).toEqual([0, 1, `  ${REBUILT}\n`]);
    const second = await quill(["find", "irst"], { env });
    expect([second.code, second.stderr]).toEqual([0, ""]);
  });

  it("is made again once when several programs find the damage together", async () => {
    const { dir, store } = await withNotes(...Array.from({ length: 4000 }, (_, i) => note(`Note ${i}`, `words of ${i} `.repeat(20))));
    store.close();
    await damage(dir);
    const run = () => {
      const child = Bun.spawn([process.execPath, join(import.meta.dirname, "../src/bin.ts"), "find", "--ranked", "words", "--json"], { env: { ...process.env, HOME: dir, NOTE_DIR: dir }, stdout: "pipe", stderr: "pipe" });
      return Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    };
    for (const [out, err, code] of await Promise.all([run(), run(), run(), run()])) {
      expect([code, err.replace(REBUILT, "").trim()]).toEqual([0, ""]);
      expect(JSON.parse(out).length).toBeGreaterThan(0);
    }
    const db = openDatabase(dir, false)!;
    expect(db.get("SELECT generation FROM search_state")).toEqual({ generation: 2 });
    db.close();
  }, 60_000);

  it("loses none of the notes being added, even ones that can only be read once", async () => {
    const { dir, store } = await withNotes(note("Alpha", "first words"));
    store.close();
    await damage(dir);
    const after = openNotes(dir);
    const more = [note("Beta", "second words"), note("Gamma", "third words")];
    after.import((function* () { yield* more; })());
    expect(after.list().map(({ title }) => title)).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(after.search("words")).toHaveLength(3);
    after.close();
  });

  it("doesn't stop notes from 0.2 being moved in", async () => {
    const { dir, store } = await withNotes(note("Alpha", "first words"));
    store.close();
    await damage(dir);
    await writeFile(join(dir, "notes.json"), JSON.stringify({ version: 1, notes: [note("Beta", "second words")] }));
    const env = { NOTE_DIR: dir };
    const moved = await quill(["migrate", "--to", "sqlite"], { env });
    expect([moved.code, moved.stderr]).toEqual([0, expect.not.stringContaining("readable")]);
    expect(JSON.parse((await quill(["find", "--ranked", "words", "--json"], { env })).stdout)).toHaveLength(2);
  });
});

it("says why the index was made again, also when another program found the reason", async () => {
  const { dir, store } = await withNotes(note("Alpha", "first words"));
  const is = (by: string) => {
    const db = openDatabase(dir, false)!;
    db.run("UPDATE search_state SET made_by = ?", by);
    db.close();
  };
  const OTHER = "The search index came from another version of quill, so it was made again. The notes are fine.";
  // What a program that found damage leaves until it's made again.
  is("");
  expect([store.search("words").length, store.notice()]).toEqual([1, REBUILT]);
  is("another");
  store.create({ title: "Beta", body: "second words" });
  store.create({ title: "Gamma", body: "third words" });
  expect([store.search("words").length, store.notice()]).toEqual([3, OTHER]);
  store.close();
});

it("finds a note that a version of quill with another index saved in between", async () => {
  const { dir, store } = await withNotes(note("Alpha", "first words"));
  store.close();
  const as = (from: string, to: string) => {
    const db = openDatabase(dir, false)!;
    db.run("UPDATE search_state SET made_by = ? WHERE made_by = ?", to, from);
    db.close();
  };
  // To this version, the index is now another's; then that other version opens the notes again.
  as(SEARCH_MADE_BY, "another");
  const here = openNotes(dir);
  here.create({ title: "Beta", body: "second words" });
  here.close();
  as("another", SEARCH_MADE_BY);
  const there = openNotes(dir);
  expect(there.search("words")).toHaveLength(2);
  there.close();
});

describe("searching on another thread", () => {
  const ask = (searcher: ReturnType<typeof openSearcher>, query: string, filter?: Filter) => new Promise<Results>((found) => void searcher.search(query, filter, found));

  it("answers only the newest search, and never one that was cancelled", async () => {
    const { dir, store } = await withNotes(note("Alpha", "first words"), note("Beta", "second words"));
    store.close();
    const searcher = openSearcher(dir);
    const answers: string[] = [];
    for (const query of ["a", "al", "alp", "b", "be"]) searcher.search(query, undefined, ({ hits }) => answers.push(`${query}: ${hits.map((hit) => hit.note.title).join()}`));
    expect((await ask(searcher, "alpha")).hits.map((hit) => hit.note.title)).toEqual(["Alpha"]);
    expect(answers).toEqual([]);
    searcher.search("beta", undefined, () => answers.push("cancelled"))();
    await ask(searcher, "first");
    expect(answers).toEqual([]);
    await searcher.close();
  });

  it("sees what was saved a moment ago, and starts before there are any notes", async () => {
    const dir = await tempDir();
    const searcher = openSearcher(dir);
    searcher.warm();
    expect(await ask(searcher, "milk")).toEqual({ hits: [], more: false });
    const store = openNotes(dir);
    store.create({ title: "Milk", body: "" });
    expect((await ask(searcher, "milk")).hits).toHaveLength(1);
    expect((await ask(searcher, "mlik")).hits).toHaveLength(1);
    store.close();
    await searcher.close();
  });

  it("makes a damaged index again, and says so with the first answer even if that came from warming up", async () => {
    const { dir, store } = await withNotes(note("Alpha", "first words"));
    store.close();
    await damage(dir);
    const searcher = openSearcher(dir);
    searcher.warm();
    const first = await ask(searcher, "words");
    expect([first.hits.length, first.notice]).toEqual([1, REBUILT]);
    expect((await ask(searcher, "words")).notice).toBeUndefined();
    await searcher.close();
  });

  describe("that doesn't work", () => {
    const worker = async (code: string) => {
      const file = join(await tempDir(), "worker.ts");
      await writeFile(file, code);
      vi.stubEnv("QUILL_SEARCH_WORKER", file);
      onTestFinished(() => void vi.unstubAllEnvs());
    };

    it.each([
      ["can't start", "throw new Error('broken');"],
      ["fails", "self.onmessage = () => { throw new Error('broken'); };"],
      ["ends without a word", "self.onmessage = () => process.exit(0);"],
    ])("says so when it %s, and can still be closed", async (_, code) => {
      await worker(code);
      const searcher = openSearcher(await tempDir());
      for (let i = 0; i < 2; i++) expect((await ask(searcher, "milk")).error).toMatchObject({ message: expect.stringContaining("Search stopped"), hint: expect.stringContaining("Your notes are fine") });
      await searcher.close();
    });

    it("doesn't keep quill from closing when it never answers", async () => {
      await worker("self.onmessage = () => { for (;;); };");
      const searcher = openSearcher(await tempDir());
      searcher.search("milk", undefined, () => {});
      const start = performance.now();
      await searcher.close();
      expect(performance.now() - start).toBeLessThan(4_000);
    });

    it("starts nothing after closing", async () => {
      await worker("self.onmessage = () => { throw new Error('started'); };");
      const searcher = openSearcher(await tempDir());
      await searcher.close();
      searcher.warm();
      const found = vi.fn();
      searcher.search("milk", undefined, found);
      await Bun.sleep(300);
      expect(found).not.toHaveBeenCalled();
    });
  });
});
