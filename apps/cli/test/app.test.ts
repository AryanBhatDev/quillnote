import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TextAttributes } from "@opentui/core";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { openDatabase } from "../src/store/open.js";
import { openNotes } from "../src/store/notes.js";
import { displayWidth } from "../src/ui/format.js";
import { seed, tempDir } from "./helpers.js";
import { putInNotebooks } from "./notebooks.js";
import { KEY, terminal, type TerminalOptions } from "./terminal.js";

const SIZES = [[80, 24], [100, 30], [120, 40]] as const;

const note = (n: number, more: Partial<Note> = {}): Note => {
  const at = new Date(Date.UTC(2026, 0, 1) - n * 60_000).toISOString();
  return { id: `n${String(n).padStart(5, "0")}`, title: `Title ${n}`, body: `Text of ${n}`, tags: [], createdAt: at, updatedAt: at, ...more };
};
const many = (count: number) => Array.from({ length: count }, (_, i) => note(i + 1));
const long = (lines: number) => Array.from({ length: lines }, (_, i) => `line ${i + 1}`).join("\n");

async function open(notes: readonly Note[], { notebooks, ...options }: TerminalOptions & { notebooks?: Record<string, string[]> } = {}) {
  const dir = await tempDir();
  if (notes.length) seed(dir, notes);
  if (notebooks) putInNotebooks(dir, notebooks);
  const t = await terminal([], { ...options, env: { NOTE_DIR: dir, ...options.env } });
  await t.waitFor("q quit");
  return { t, dir };
}
/** What's on disk, newest first. */
function saved(dir: string): Note[] {
  const store = openNotes(dir);
  const notes = [...store.each()];
  store.close();
  return notes;
}
const rows = (screen: string) => screen.replace(/\n$/, "").split("\n");
/** Esc and a key right after it would be read as Alt and that key. */
const NO_SEARCH = /^(?![\s\S]*esc clear)/;
const quit = async (t: Awaited<ReturnType<typeof terminal>>) => {
  await t.press("q");
  expect((await t.result).code).toBe(0);
};

/** What one pane says, with its wrapped lines joined. */
const pane = (screen: string, index: number) => rows(screen).slice(2, -3).map((line) => line.split("│")[index]!.trim()).join(" ").replace(/\s+/g, " ");

/** The frame is whole: panes side by side, every line between them unbroken, and nothing outside the terminal. */
function expectWhole(screen: string, columns: number, height: number) {
  const lines = rows(screen);
  expect(lines).toHaveLength(height);
  for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(columns);
  const joints = (line: string, of: string) => Array.from(line).flatMap((ch, i) => (of.includes(ch) ? [i] : []));
  const across = joints(lines[1]!, "┼");
  expect(across).toHaveLength(2);
  expect(joints(lines[height - 3]!, "┴")).toEqual(across);
  for (const line of [lines[0]!, ...lines.slice(2, height - 3)]) {
    // Column by column: a wide character before a line takes two.
    let column = 0;
    const at: number[] = [];
    for (const { segment } of new Intl.Segmenter().segment(line)) {
      if (segment === "│") at.push(column);
      column += displayWidth(segment);
    }
    expect(at, line).toEqual(across);
  }
  expect(screen).toContain("q quit");
}

describe("the app at each size", () => {
  it.each(SIZES)("%i×%i shows notebooks, notes and the note side by side, whole", async (columns, height) => {
    const notes = [
      note(1, { title: "A title much too long for its column, which ends in an ellipsis instead of running over", body: `${"wrapped words ".repeat(40)}\n${"x".repeat(300)}`, tags: ["work", "ideas"] }),
      note(2, { title: "日本語のとても長いタイトルがここにありますので切り取られます 🎉🎉🎉" }),
      ...many(60).slice(2),
    ];
    const { t } = await open(notes, { columns, rows: height, notebooks: { Work: ["n00001"], "Work/A notebook with a very long name": ["n00002"] } });
    const screen = await t.waitFor(/Note +\d+\/\d+/);
    expect(screen).toContain("wrapped words");
    expectWhole(screen, columns, height);
    expect(rows(screen)[0]).toMatch(/Library +1\/\d+ │ Notes +1\/60 │ Note +\d+\/\d+/);
    expect(rows(screen)[2]).toMatch(/› All notes +60 │ › A title much.*… .* │ n00001 · 2025-12-31.* · #/);
    for (const hint of ["n new", "e edit", "d delete", "y copy", "/ search", "↑↓ move", "tab next pane", "q quit"]) expect(screen).toContain(hint);
    await quit(t);
  });

  it("stays whole at any size, keeps the note selected, and shows one pane when three don't fit", async () => {
    const { t } = await open(many(200), { columns: 120, rows: 40 });
    await t.press(...Array<string>(30).fill("j"));
    await t.waitFor("Text of 31");
    for (const [columns, height] of [[80, 24], [76, 10], [200, 60], [100, 30], [300, 12]] as const) {
      t.resize(columns, height);
      const screen = await t.waitFor(/q quit/);
      expectWhole(await t.waitFor(new RegExp(`^(?:.*\n){${height}}$`)), columns, height);
      expect(screen).toMatch(/› Title 31 /);
    }
    for (const [columns, height] of [[75, 24], [40, 10], [20, 6], [5, 3], [1, 1]] as const) {
      t.resize(columns, height);
      const lines = rows(await t.waitFor(new RegExp(`^(?:.*\n?){${height}}$`)));
      for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    }
    t.resize(60, 20);
    expect(await t.waitFor("› Title 31")).not.toContain("Library");
    await t.press(KEY.tab);
    await t.waitFor("Text of 31");
    t.resize(80, 24);
    expectWhole(await t.waitFor("› Title 31"), 80, 24);
    await quit(t);
  });
});

describe("focus, position and keys", () => {
  it("marks the focused pane without colour, and Tab, arrows and h/l move it", async () => {
    const { t } = await open(many(3), { columns: 80, rows: 24 });
    const heavy = () => rows(t.screen())[1]!.split("┼").map((part) => part.includes("━"));
    expect(heavy()).toEqual([false, true, false]);
    const steps: [string, boolean[]][] = [
      [KEY.tab, [false, false, true]], [KEY.tab, [true, false, false]], ["\u001b[Z", [false, false, true]],
      [KEY.left, [false, true, false]], ["h", [true, false, false]], ["h", [true, false, false]],
      ["l", [false, true, false]], [KEY.right, [false, false, true]], [KEY.right, [false, false, true]],
    ];
    for (const [key, focus] of steps) {
      await t.press(key);
      expect(heavy(), JSON.stringify(key)).toEqual(focus);
    }
    await t.press(KEY.escape);
    await t.waitFor(/─┼─━+─┼─/);
    await quit(t);
  });

  it("uses the accent on the focused pane when colour is on, and none with NO_COLOR", async () => {
    for (const [env, coloured] of [[{ NO_COLOR: undefined }, true], [{}, false]] as const) {
      const { t } = await open(many(3), { env });
      const name = t.spans()[0]!.spans.find((span) => span.text.startsWith("Notes"))!;
      expect(Boolean(name.attributes & TextAttributes.BOLD)).toBe(true);
      expect(name.fg.toInts().slice(0, 3).join() === "94,155,255").toBe(coloured);
      await quit(t);
    }
  });

  it("scrolls the focused note, and says where it is", async () => {
    const { t } = await open([note(1, { body: long(100) }), note(2)], { columns: 80, rows: 24 });
    await t.waitFor(/Note +17\/100/);
    expect(t.screen()).toContain("JK scroll");
    await t.press("J", "\u001b[1;2B");
    await t.waitFor(/Note +19\/100/);
    expect(t.screen()).not.toMatch(/line 2 /);
    await t.press("l", "G");
    expect(await t.waitFor(/Note +100\/100/)).toContain("line 100");
    await t.press("g", "j", KEY.pageDown);
    await t.waitFor(/Note +35\/100/);
    await t.press("h", "j");
    await t.waitFor("Text of 2");
    await t.press("k");
    expect(await t.waitFor(/Note +17\/100/)).toContain("line 1 ");
    await quit(t);
  });

  it("shows the notes of the chosen notebook, and its place", async () => {
    const { t } = await open(many(5), { notebooks: { Home: [], Work: ["n00002", "n00004"], "Work/Deep": ["n00005"] } });
    await t.press("h", "j", "j", "j", "j", "j");
    expect(await t.waitFor("No notes in this notebook.")).toContain("Choose All notes to see the rest.");
    await t.press("j");
    const screen = await t.waitFor("Text of 2");
    // With the note of the notebook inside it.
    expect(rows(screen)[0]).toMatch(/Library +7\/8 │ Notes · \S+ +1\/3/);
    expect(screen).not.toContain("Title 1");
    await t.press("j");
    await t.waitFor("Text of 5");
    await t.press(KEY.enter, "g");
    await t.press("h", "g");
    await t.waitFor(/Notes +1\/5/);
    await quit(t);
  });
});

describe("titles in the list", () => {
  it("are cut only when they reach the age beside them", async () => {
    const at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    const add = (id: string, title: string, hours: number) => ({ id, title, body: "", tags: [], createdAt: at(hours), updatedAt: at(hours) });
    const { t } = await open([add("aaaaa1", "Release checklist", 49), add("aaaaa2", "Release checklists of the spring", 50)], { columns: 80, rows: 24 });
    const screen = await t.waitFor("aaaaa1");
    expect(screen).toMatch(/Release checklist +2d/);
    expect(screen).toMatch(/Release checklists \S*… +2d/);
    await quit(t);
  });
});

describe("the 0.2 list keys", () => {
  it("j k, arrows, g G, Home End and Page keys move through 10,000 notes", async () => {
    const { t } = await open(many(10_000), { columns: 80, rows: 24 });
    const steps: [string, number][] = [
      ["j", 2], [KEY.down, 3], ["k", 2], [KEY.up, 1], [KEY.up, 1], [KEY.pageDown, 20], [KEY.pageUp, 1],
      ["G", 10_000], ["j", 10_000], ["g", 1], [KEY.end, 10_000], [KEY.home, 1],
    ];
    for (const [key, at] of steps) {
      await t.press(key);
      expect(await t.waitFor(`Text of ${at} `)).toMatch(new RegExp(`Notes +${at.toLocaleString("en-US")}/10,000`));
      expect(t.screen()).toMatch(new RegExp(`› Title ${at} `));
    }
    await quit(t);
  });

  it("a move rewrites only what changed, also when the list scrolls", async () => {
    const { t } = await open(many(200), { columns: 120, rows: 40 });
    await t.press(...Array<string>(60).fill("j"));
    await t.waitFor("61/200");
    const before = t.texts();
    await t.press("j");
    await t.waitFor("62/200");
    const rewritten = [...t.texts()].filter(([element, content]) => before.get(element) !== content);
    // The new row, the row left and the row chosen, the note's details and text, and the two positions.
    expect(rewritten.length).toBeGreaterThan(0);
    expect(rewritten.length).toBeLessThanOrEqual(10);
    const shown = rows(t.screen()).slice(2, -3).map((line) => line.split("│")[1]!.match(/Title (\d+)/)![1]);
    expect(shown).toEqual(Array.from({ length: 35 }, (_, i) => String(28 + i)));
    await quit(t);
  });

  it("lines up ages after emoji, wide and combined characters", async () => {
    const titles = ["plain", "👨‍👩‍👧 family", "🇮🇳 flag", "❤️ heart", "e\u0301 accent", "日本語", "👍🏽 thumb", "a\tb tab"];
    const { t } = await open(titles.map((title, i) => note(i + 1, { title })), { columns: 80, rows: 24, env: { NO_COLOR: undefined } });
    // In the terminal's cells: how wide it makes some emoji differs from what quill counts.
    const ends = t.spans().slice(2, 2 + titles.length).map(({ spans }) => {
      let column = 0;
      for (const { text, width } of spans) {
        // The age, perhaps with the line after the pane in the same look.
        const age = /(\d+(mo|[mhdwy])|just now) *(│|$)/.exec(text);
        if (age) return column + age.index + age[1]!.length;
        column += width;
      }
      return undefined;
    });
    expect(ends[0]).toBeGreaterThan(0);
    expect(new Set(ends), JSON.stringify(ends)).toHaveLength(1);
    await quit(t);
  });

  it("/ searches titles, tags and texts; Enter keeps the matches and Esc clears them", async () => {
    const { t } = await open([note(1), note(2, { title: "Zebra" }), note(3, { body: "a zebra in the text" }), note(4, { tags: ["zebra"] })]);
    await t.press("/", ..."zebra");
    let screen = await t.waitFor(/Notes +1\/3/);
    expect(screen).toContain("/ zebra");
    expect(screen).toContain("enter done");
    expect(screen).toContain("› Zebra");
    await t.press(KEY.down);
    await t.press(KEY.enter, "g", "j");
    await t.waitFor(/2\/3/);
    await t.press(KEY.escape);
    screen = await t.waitFor(/\/4 │/);
    expect(screen).not.toContain("/ zebra");
    await t.press("/", ..."qqq");
    expect(await t.waitFor('No notes match "qqq".')).toContain("Press esc to clear the search.");
    await t.press(KEY.escape);
    await t.waitFor(/Notes +1\/4/);
    await quit(t);
  });

  it("underlines what matched in the list and the note, without colour too, and shows where a long text matched", async () => {
    const { t } = await open([note(1, { title: "Zebra plan", body: "nothing" }), note(2, { title: "Far", body: `${long(80)}\nthe last zebra of all` }), note(3, { title: "Other", body: "nothing" })], { env: { NO_COLOR: "1" } });
    const underlined = () => t.spans().flatMap((line) => line.spans).filter((span) => span.attributes & TextAttributes.UNDERLINE).map((span) => span.text);
    await t.press("/", ..."zeb");
    // Two of the three notes match, so this is only on screen once the search has answered.
    await t.waitFor(/Notes +1\/2/);
    expect(underlined()).toEqual(["Zeb"]);
    await t.press(KEY.down);
    expect(pane(await t.waitFor(/Match: /), 2)).toContain("zebra");
    expect(underlined()).toEqual(expect.arrayContaining(["Zeb", "zeb"]));
    await t.press(KEY.escape);
    await t.waitFor(NO_SEARCH);
    await quit(t);
  });

  it("opens a match in the editor, and then finds what was typed there", async () => {
    const { t } = await open([note(1, { title: "Alpha" }), note(2, { title: "Beta" })]);
    // The letters are also keys of the list and the editor.
    await t.press("/", ..."alpha");
    await t.waitFor(/Notes +1\/1/);
    await t.press(KEY.enter);
    await t.waitFor("e edit");
    await t.press("e");
    await t.waitFor("esc");
    await t.press(..."quendy ");
    await t.waitFor("quendy ");
    await t.press(KEY.escape);
    await t.waitFor("e edit");
    await t.press(KEY.escape);
    await t.waitFor(NO_SEARCH);
    await t.press("/", ..."quendy");
    await t.waitFor(/Notes +1\/1/);
    expect(await t.waitFor("Match: ")).toContain("› Alpha");
    await t.press(KEY.escape);
    await t.waitFor(NO_SEARCH);
    await quit(t);
  });

  it("searches only the chosen notebook, and says when there are more matches than it lists", async () => {
    const { t } = await open(many(250), { columns: 120, rows: 40, notebooks: { Work: ["n00240", "n00250"] } });
    await t.press("/", ..."title");
    await t.waitFor(/Notes +1\/50\+/);
    // Recent, Favorites, Archive and Trash are above it, and passing them keeps the search.
    await t.press(KEY.enter, "h", "j", "j", "j", "j", "j");
    await t.waitFor(/Notes · Work +1\/2 /);
    await t.press(KEY.escape);
    await t.waitFor(NO_SEARCH);
    await quit(t);
  });

  it("says that the search index was made again once the search field is done with, and loses no key", async () => {
    const dir = await tempDir();
    seed(dir, [note(1, { title: "Zebra" }), note(2)]);
    const db = openDatabase(dir, false)!;
    db.run("UPDATE search_state SET made_by = 'another version'");
    db.close();
    const t = await terminal([], { env: { NOTE_DIR: dir } });
    await t.waitFor("q quit");
    await t.press("/", ..."zebra");
    expect(await t.waitFor(/Notes +1\/1/)).toContain("/ zebra");
    await t.press(KEY.enter);
    const screen = await t.waitFor("The search index came from another version of quill, so it was made again.");
    expect(screen).toContain("The notes are fine.");
    await t.press(KEY.escape);
    await t.waitFor("q quit");
    await quit(t);
  });

  it("n saves a new note, y copies, d asks and deletes", async () => {
    // Stand-ins for the clipboard tools, so the test never touches the real one.
    const bin = await tempDir();
    for (const tool of ["pbcopy", "xclip", "xsel", "wl-copy"]) await writeFile(join(bin, tool), `#!/bin/sh\n/bin/cat > '${bin}/copied'\n`, { mode: 0o755 });
    const { t, dir } = await open(many(2), { env: { PATH: bin, WAYLAND_DISPLAY: "w", DISPLAY: ":0" } });
    await t.press("y");
    await t.waitFor("✓ Copied n00001  Title 1");
    expect(await readFile(join(bin, "copied"), "utf8")).toBe("Text of 1");
    await t.waitFor("q quit");
    await t.press("n");
    await t.waitFor("Enter next");
    await t.press("Milk", KEY.enter);
    await t.waitFor("Body");
    await t.press("two pints", KEY.enter);
    await t.waitFor(/✓ Saved .*Milk/);
    expect(await t.waitFor(/› Milk/)).toContain("two pints");
    expect(saved(dir).map((n) => n.title)).toEqual(["Milk", "Title 1", "Title 2"]);
    await t.waitFor("q quit");
    await t.press("d");
    await t.waitFor('Delete "Milk"?');
    await t.press("n");
    await t.waitFor("q quit");
    expect(saved(dir)).toHaveLength(3);
    await t.press("d");
    await t.waitFor('Delete "Milk"?');
    await t.press("y");
    await t.waitFor(/✓ Moved .*Milk to Trash/);
    expect(t.screen()).toContain("› Title 1");
    expect(saved(dir).map((n) => n.title)).toEqual(["Title 1", "Title 2"]);
    await quit(t);
  });

  it("backing out of a new note changes nothing and comes back to the app", async () => {
    const { t, dir } = await open(many(2));
    await t.press("n");
    await t.waitFor("Enter next");
    await t.press(KEY.ctrlC);
    await t.waitFor("Nothing saved.");
    await t.waitFor("q quit");
    expect(saved(dir)).toHaveLength(2);
    await quit(t);
  });

  it("E opens the user's editor and saves what it wrote", async () => {
    const editor = join(await tempDir(), "editor");
    await writeFile(editor, `#!/bin/sh\nprintf -- '---\\ntitle: Edited\\n---\\n\\nnew text\\n' > "$1"\n`, { mode: 0o755 });
    const { t, dir } = await open(many(2), { env: { EDITOR: editor, PATH: process.env.PATH } });
    await t.press("j", "E");
    await t.waitFor("✓ Saved n00002  Edited");
    expect(t.screen()).toContain("› Edited");
    expect(t.screen()).toContain("new text");
    expect(saved(dir).map((n) => [n.title, n.body])).toEqual([["Edited", "new text"], ["Title 1", "Text of 1"]]);
    await t.waitFor("q quit");
    await quit(t);
  });

  it("Ctrl+C quits, also while searching", async () => {
    const { t } = await open(many(2));
    await t.press("/", "a", KEY.ctrlC);
    expect(await t.result).toEqual({ code: 0, stdout: "", stderr: "" });
  });
});

describe("empty states", () => {
  it.each(SIZES)("%i×%i: with no notes, each pane says what to do next, and only keys that work are shown", async (columns, height) => {
    const { t } = await open([], { columns, rows: height });
    expect(pane(t.screen(), 0)).toContain("N makes one.");
    expect(pane(t.screen(), 1)).toContain("No notes yet. Press n to write one.");
    expect(pane(t.screen(), 2)).toContain("No note to show. The note you select in the list opens here.");
    expect(t.screen()).not.toContain("e edit");
    expectWhole(t.screen(), columns, height);
    await t.press("e");
    await t.waitFor("No note is selected.");
    await quit(t);
  });

  it("a note without text says how to add some", async () => {
    const { t } = await open([note(1, { body: "" })]);
    expect(pane(t.screen(), 2)).toContain("No body yet. Press e to edit.");
    await quit(t);
  });
});

it("nothing moves by itself: a key is one or two frames, then the app is still", async () => {
  const { t } = await open(many(100));
  await new Promise((resolve) => setTimeout(resolve, 200));
  const before = t.frames();
  await t.press("j");
  await t.waitFor("Text of 2 ");
  await new Promise((resolve) => setTimeout(resolve, 500));
  const after = t.frames();
  expect(after - before).toBeLessThanOrEqual(2);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(t.frames()).toBe(after);
  await quit(t);
});
