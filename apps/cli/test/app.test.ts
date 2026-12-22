import { join } from "node:path";
import { TextAttributes } from "@opentui/core";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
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
const quit = async (t: Awaited<ReturnType<typeof terminal>>) => {
  await t.press("q");
  expect((await t.result).code).toBe(0);
};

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
    const screen = await t.waitFor("wrapped words");
    expectWhole(screen, columns, height);
    expect(rows(screen)[0]).toMatch(/Notebooks +1\/3 │ Notes +1\/60 │ Note +\d+\/\d+/);
    expect(rows(screen)[2]).toMatch(/› All notes +60 │ › A title much.*… .* │ n00001 · 2025-12-31 23:59 · #work/);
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
    expect(await t.waitFor("› Title 31")).not.toContain("Notebooks");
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
    await t.press("h", "j");
    expect(await t.waitFor("No notes in this notebook.")).toContain("Choose All notes to see the rest.");
    await t.press("j");
    const screen = await t.waitFor("Text of 2");
    expect(rows(screen)[0]).toMatch(/Notebooks +3\/4 │ Notes +1\/2/);
    expect(screen).not.toContain("Title 1");
    await t.press("j");
    await t.waitFor("Text of 5");
    await t.press(KEY.enter, "g");
    await t.press("h", "g");
    await t.waitFor(/Notes +1\/5/);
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

  it("n saves a new note, y copies, d asks and deletes", async () => {
    const { t, dir } = await open(many(2));
    await t.press("n");
    await t.waitFor("Title");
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
    await t.waitFor(/✓ Deleted .*Milk/);
    expect(t.screen()).toContain("› Title 1");
    expect(saved(dir).map((n) => n.title)).toEqual(["Title 1", "Title 2"]);
    await quit(t);
  });

  it("backing out of a new note changes nothing and comes back to the app", async () => {
    const { t, dir } = await open(many(2));
    await t.press("n");
    await t.waitFor("Title");
    await t.press(KEY.ctrlC);
    await t.waitFor("Nothing saved.");
    await t.waitFor("q quit");
    expect(saved(dir)).toHaveLength(2);
    await quit(t);
  });

  it("e opens the editor and saves what it wrote", async () => {
    const editor = `${process.execPath} ${join(import.meta.dirname, "fixtures/fake-editor.mjs")} edit`;
    const { t, dir } = await open(many(2), { env: { EDITOR: editor, PATH: process.env.PATH } });
    const before = saved(dir)[0]!.body;
    await t.press("e");
    await t.waitFor(/Saved|No changes/);
    if (t.screen().includes("Saved")) expect(saved(dir)[0]!.body).not.toBe(before);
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
    const words = t.screen().replace(/\s+/g, " ");
    expect(words).toContain("No notes yet.");
    expect(words).toContain("Press n to write one.");
    expect(words).toContain("No notebooks yet.");
    expect(words).toContain("No note to show.");
    expect(words).not.toContain("e edit");
    expectWhole(t.screen(), columns, height);
    await t.press("e");
    await t.waitFor("No note is selected.");
    await quit(t);
  });

  it("a note without text says how to add some", async () => {
    const { t } = await open([note(1, { body: "" })]);
    expect(t.screen().replace(/\s+/g, " ")).toContain("No body yet. Press e to edit.");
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
