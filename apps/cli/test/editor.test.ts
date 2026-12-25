import { TextAttributes } from "@opentui/core";
import { chmod, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { theme } from "../src/app/theme.js";
import type { Note } from "../src/note.js";
import { openNotes } from "../src/store/notes.js";
import { seed, tempDir } from "./helpers.js";
import { KEY, terminal } from "./terminal.js";

const SIZES = [[80, 24], [100, 30], [120, 40]] as const;
const CTRL = { a: "\x01", t: "\x14", v: "\x16", x: "\x18", y: "\x19", z: "\x1a", right: "\x1b[1;5C", end: "\x1b[1;5F", home: "\x1b[1;5H" };
const SHIFT = { left: "\x1b[1;2D", right: "\x1b[1;2C" };
const DELETE = "\x1b[3~";
const pasted = (text: string) => `\x1b[200~${text}\x1b[201~`;

const note = (n: number, body = `Text of ${n}`): Note => {
  const at = new Date(Date.UTC(2026, 0, 1) - n * 60_000).toISOString();
  return { id: `n0000${n}`, title: `Title ${n}`, body, tags: ["work"], createdAt: at, updatedAt: at };
};

/** quill with these notes, and clipboard tools that only touch a file of the test's own. */
async function open(notes: readonly Note[], { columns = 100, rows = 30, env = {}, home }: { columns?: number; rows?: number; env?: Record<string, string>; home?: string } = {}) {
  const dir = await tempDir();
  seed(dir, notes);
  const bin = await tempDir();
  const clipboard = join(bin, "clipboard");
  for (const tool of ["pbcopy", "wl-copy", "xclip", "xsel"]) await writeFile(join(bin, tool), `#!/bin/sh\n/bin/cat > '${clipboard}'\n`, { mode: 0o755 });
  for (const tool of ["pbpaste", "wl-paste"]) await writeFile(join(bin, tool), `#!/bin/sh\n/bin/cat '${clipboard}'\n`, { mode: 0o755 });
  const t = await terminal([], { columns, rows, ...(home ? { home } : {}), env: { NOTE_DIR: dir, PATH: bin, WAYLAND_DISPLAY: "w", TMPDIR: bin, ...env } });
  await t.waitFor("q quit");
  return { t, dir, bin, clipboard };
}
function saved(dir: string): Note[] {
  const store = openNotes(dir);
  try {
    return [...store.each()].sort((a, b) => a.id.localeCompare(b.id));
  } finally {
    store.close();
  }
}
const body = (dir: string, id = "n00001") => saved(dir).find((n) => n.id === id)?.body;
const other = <T>(dir: string, use: (store: ReturnType<typeof openNotes>) => T): T => {
  const store = openNotes(dir);
  try {
    return use(store);
  } finally {
    store.close();
  }
};

describe("writing in the editor", () => {
  it.each(SIZES)("%i×%i: e opens it, what's typed is saved by itself, and the header says so", async (columns, rows) => {
    const { t, dir } = await open([note(1), note(2)], { columns, rows });
    await t.press("e");
    await t.waitFor("esc done");
    await t.press(..."Hi? njq/ ");
    await t.waitFor("saving…");
    expect(t.screen()).toContain("Hi? njq/ Text of 1");
    await t.waitFor(/Note · saved/);
    expect(body(dir)).toBe("Hi? njq/ Text of 1");
    expect(saved(dir)[0]).toMatchObject({ title: "Title 1", tags: ["work"] });
    await t.press(KEY.escape);
    await t.waitFor("tab next pane");
    expect(t.screen()).toContain("Hi? njq/ Text of 1");
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });

  it("Enter in the list opens it, and Up, Enter and n then act on the text", async () => {
    const { t, dir } = await open([note(1, "one\ntwo"), note(2)]);
    await t.press(KEY.enter, KEY.down, KEY.enter, KEY.up, "n", "?", KEY.escape);
    await t.waitFor("tab next pane");
    expect(t.screen()).toContain("› Title 1");
    await t.press(KEY.ctrlC);
    await t.result;
    expect(body(dir)).toBe("one\nn?\ntwo");
  });

  it("keeps every key when they all arrive at once, and saves before quitting", async () => {
    const { t, dir } = await open([note(1, "")]);
    await t.press(`ehello there${KEY.ctrlC}`);
    expect(await t.result).toEqual({ code: 0, stdout: "", stderr: "" });
    expect(body(dir)).toBe("hello there");
  });

  it("copies, cuts and pastes, and Ctrl+C with a selection doesn't quit", async () => {
    const { t, dir, clipboard } = await open([note(1, "abc")]);
    await t.press("e", SHIFT.right, SHIFT.right, KEY.ctrlC);
    await t.waitFor("Copied the selected text");
    expect(await readFile(clipboard, "utf8")).toBe("ab");
    await t.press(CTRL.x);
    await t.waitFor("Cut the selected text");
    await t.press(CTRL.end, CTRL.v, CTRL.v);
    await writeFile(clipboard, "from\r\nelsewhere");
    await t.press(CTRL.v, KEY.ctrlC);
    await t.result;
    expect(body(dir)).toBe("cababfrom\nelsewhere");
  });

  it("undoes and redoes a word, a run of deletions or a paste at a time", async () => {
    const { t, dir } = await open([note(1, "")]);
    const now = async () => {
      await t.press(KEY.escape);
      await t.waitFor("tab next pane");
      return body(dir);
    };
    await t.press("e", ..."one two three", KEY.backspace, KEY.backspace, pasted("X\nY"));
    await t.press(CTRL.z);
    await t.waitFor(/one two thr +$/m);
    await t.press(CTRL.z);
    await t.waitFor("one two three");
    await t.press(CTRL.z, CTRL.z, CTRL.y);
    await t.waitFor(/Note · saved/);
    expect(await now()).toBe("one two ");
    await t.press(KEY.ctrlC);
    await t.result;
  });

  it("starts a new undo step after a redo that had nothing to redo", async () => {
    const { t, dir } = await open([note(1, "")]);
    await t.press("e", ..."one", CTRL.y, ..."two", CTRL.z, KEY.ctrlC);
    await t.result;
    expect(body(dir)).toBe("one");
  });

  it.each(SIZES)("%i×%i: the title is over the text, and is edited and saved like it", async (columns, rows) => {
    const { t, dir } = await open([note(1), note(2)], { columns, rows });
    await t.press("e");
    await t.waitFor("esc done");
    // Up from the first line, or ctrl+t from anywhere.
    await t.press(KEY.up, CTRL.end, ..." renamed");
    await t.waitFor("Title 1 renamed");
    await t.waitFor("enter text");
    await t.waitFor(/Note · saved/);
    expect(saved(dir)[0]).toMatchObject({ title: "Title 1 renamed", body: "Text of 1", tags: ["work"] });
    await t.press(KEY.enter, ..."More. ", CTRL.t, CTRL.z, pasted("x\ny"));
    await t.press(KEY.escape);
    // The list has it once it's saved.
    await t.waitFor(/› Title 1 x y/);
    expect(saved(dir)[0]).toMatchObject({ title: "Title 1 x y", body: "More. Text of 1" });
    await t.press("q");
    await t.result;
  });

  it("says nothing about saving when a note is only opened", async () => {
    const { t } = await open([note(1)]);
    await t.press("e");
    for (let i = 0; i < 20; i++) {
      expect(t.screen()).not.toContain("saving…");
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await t.press(KEY.ctrlC);
    await t.result;
  });

  it("an empty title keeps the one the note had, and one that's too long says why nothing is saved", async () => {
    const { t, dir } = await open([note(1)]);
    await t.press("e", CTRL.t, CTRL.a, KEY.backspace);
    await t.waitFor(/Note · saved/);
    expect(saved(dir)[0]!.title).toBe("Title 1");
    await t.press(pasted("x".repeat(201)));
    await t.waitFor("The title is 201 characters long; the limit is 200.");
    await t.press(KEY.backspace);
    await t.waitFor(/Note · saved/);
    expect(saved(dir)[0]!.title).toBe("x".repeat(200));
    await t.press(KEY.ctrlC);
    expect((await t.result).stderr).toBe("");
  });

  it("wraps a very long line anywhere, because wrapping it by words takes too long for a key", async () => {
    const { t } = await open([note(1, "abcdef ".repeat(40_000)), note(2, "abcdef ".repeat(400))]);
    await t.press("e");
    await t.waitFor("esc done");
    await t.waitFor(/(abcdef ){5}abc/);
    await t.press(KEY.escape);
    await t.waitFor("tab next pane");
    await t.press("h", "j", "e");
    await t.waitFor("esc done");
    expect(t.screen()).not.toMatch(/(abcdef ){5}abc/);
    await t.press(KEY.ctrlC);
    await t.result;
  });

  it("E opens the user's own editor, with what was just typed", async () => {
    const editor = join(await tempDir(), "editor");
    await writeFile(editor, `#!/bin/sh\n/bin/echo outside >> "$1"\n`, { mode: 0o755 });
    const { t, dir } = await open([note(1, "")], { env: { EDITOR: editor } });
    await t.press("e", ..."inside", KEY.escape);
    // Any sooner, and the terminal means alt+E.
    await t.waitFor("tab next pane");
    await t.press("E");
    await t.waitFor("✓ Saved n00001");
    expect(body(dir)).toBe("inside\noutside");
    await t.press("q");
    await t.result;
  });
});

describe("what the editor shows", () => {
  const TITLE = "Plan for the first public release of quill, with everything that has to be in it before it goes out";

  it.each(SIZES)("%i×%i: a title that doesn't fit has … where it's cut", async (columns, rows) => {
    const { t } = await open([{ ...note(1), title: TITLE }], { columns, rows });
    await t.press("e");
    await t.waitFor("esc done");
    const shown = () => t.screen().split("\n")[2]!.split("│").at(-1)!.trim();
    expect(shown()).toMatch(/^Plan for the.*…$/);
    await t.press(CTRL.t, CTRL.end);
    await t.waitFor(/│ ….*it goes out/);
    expect(shown()).toMatch(/^….*out$/);
    await t.press(KEY.ctrlC);
    await t.result;
  });

  it("the title is underlined while it has the keys, without colour too", async () => {
    const { t } = await open([note(1)]);
    await t.press("e");
    await t.waitFor("esc done");
    const title = () => t.spans()[2]!.spans.findLast(({ text }) => text.includes("Title 1"))!.attributes;
    await expect.poll(title).toBe(TextAttributes.BOLD);
    await t.press(CTRL.t);
    await expect.poll(title).toBe(TextAttributes.BOLD | TextAttributes.UNDERLINE);
    await t.press(KEY.ctrlC);
    await t.result;
  });

  it("ctrl+c is said to copy while text is selected, and to quit when none is", async () => {
    const { t } = await open([note(1, "abc")]);
    await t.press("e", SHIFT.right);
    await t.waitFor("ctrl+c copy");
    expect(t.screen()).not.toContain("quit");
    await t.press(KEY.backspace);
    await t.waitFor("ctrl+c quit");
    await t.press(KEY.ctrlC);
    await t.result;
  });

  it("selected text can be read on a light background too", async () => {
    const { t } = await open([note(1, "abc")]);
    await t.press("e", SHIFT.right, SHIFT.right);
    await t.waitFor("ctrl+c copy");
    const { fg, bg } = t.spans().flatMap(({ spans }) => spans).find(({ text }) => text === "ab")!;
    // Neither is the terminal's own colour, which could be the same as the other.
    expect([fg, bg].map((color) => color.toInts())).toEqual([[255, 255, 255, 255], [107, 107, 107, 255]]);
    await t.press(KEY.ctrlC, KEY.escape);
    await t.waitFor("tab next pane");
    await t.press("q");
    await t.result;
  });

  it.each([[false, 0], [true, 1]] as const)("colours can be read on their background (light: %s)", (light, background) => {
    const { focus, match, done, error } = theme(true, light);
    for (const { fg } of [focus, match, done, error]) {
      const [r, g, b] = [fg!.r, fg!.g, fg!.b].map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const [low, high] = [luminance, background].sort((a, b) => a - b) as [number, number];
      expect((high + 0.05) / (low + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("when saving goes wrong", () => {
  it("keeps the text and says so while the disk can't be written, then saves it", async () => {
    const { t, dir } = await open([note(1)]);
    const files = (await readdir(dir)).map((name) => join(dir, name));
    await t.press("e");
    for (const file of files) await chmod(file, 0o444);
    await chmod(dir, 0o555);
    try {
      await t.press(..."kept ");
      await t.waitFor("Note · ✗ not saved");
      await t.waitFor(`Not saved: Can't write to`);
      await t.press(..."more ");
      expect(t.screen()).toContain("Note · ✗ not saved");
      expect(t.screen()).toContain("kept more Text of 1");
      expect(body(dir)).toBe("Text of 1");
      // Quitting says it first, and the text is still there.
      await t.press(KEY.ctrlC);
      await t.waitFor("Press ctrl+c again to quit");
    } finally {
      await chmod(dir, 0o755);
      for (const file of files) await chmod(file, 0o644);
    }
    await t.waitFor(/Note · saved/);
    expect(body(dir)).toBe("kept more Text of 1");
    await t.press(KEY.ctrlC);
    expect((await t.result).stderr).toBe("");
  });

  it("puts the text into a file when the user quits anyway", async () => {
    const home = await tempDir();
    const { t, dir } = await open([note(1)], { home });
    const files = (await readdir(dir)).map((name) => join(dir, name));
    await t.press("e");
    for (const file of files) await chmod(file, 0o444);
    await chmod(dir, 0o555);
    try {
      await t.press(..."kept ", KEY.ctrlC);
      await t.waitFor("Press ctrl+c again to quit");
      await t.press(KEY.ctrlC);
      const { stderr } = await t.result;
      expect(stderr).toContain("Your last changes couldn't be saved to the note.");
      const file = /in (\/.*\.md)\./.exec(stderr)![1]!;
      expect(await readFile(file, "utf8")).toContain("kept Text of 1");
      // Every start says so, until the file is gone.
      const again = { columns: 80, rows: 24, home, env: { NOTE_DIR: dir } };
      for (let start = 0; start < 2; start++) {
        const next = await terminal([], again);
        await next.waitFor("Unsaved changes are in this file until you delete it:");
        expect(next.screen()).toContain(file.replace(home, "~"));
        await next.press("j");
        await next.waitFor("q quit");
        await next.press("q");
        await next.result;
      }
      expect(await readFile(file, "utf8")).toContain("kept Text of 1");
      await rm(file);
      const last = await terminal([], again);
      await last.waitFor("q quit");
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(last.screen()).not.toContain("Unsaved");
      await last.press("q");
      await last.result;
    } finally {
      await chmod(dir, 0o755);
    }
  });

  it.each(["changed", "deleted"] as const)("puts the text into a new note when another program %s this one, and goes on saving there", async (why) => {
    const { t, dir } = await open([note(1), note(2)]);
    await t.press("e");
    await t.waitFor("esc done");
    other(dir, (store) => (why === "deleted" ? store.trash(["n00001"]) : store.update("n00001", 1, { title: "Title 1", body: "theirs", tags: [] })));
    await t.press(..."mine ");
    await t.waitFor("Note · saved as new note");
    await t.waitFor(`Another program ${why} n00001. Your text is in a new note, `);
    await t.press(..."more ");
    await t.waitFor(/more Text of 1/);
    await t.press(KEY.ctrlC);
    await t.result;
    const notes = saved(dir);
    expect(notes.find((n) => n.id === "n00001")?.body).toBe(why === "deleted" ? undefined : "theirs");
    expect(notes.filter((n) => n.id !== "n00001" && n.id !== "n00002").map((n) => [n.title, n.body])).toEqual([["Title 1", "mine more Text of 1"]]);
  });
});

/** The simplest editor that could be right: a string, and undo as a list of whole texts. */
class Model {
  text = "";
  at = 0;
  anchor: number | undefined;
  #past: string[] = [];
  #future: string[] = [];
  #last = "";
  /** Without grapheme support, as here, a character is a letter with its marks. */
  #stops = () => [0, ...Array.from(this.text.matchAll(/\n|\P{M}[\p{M}\u200d\ufe0f]*/gsu), (m) => m.index + m[0].length)];
  #next = (by: number) => { const s = this.#stops(); return s[Math.max(0, Math.min(s.length - 1, s.indexOf(this.at) + by))]!; };
  #put(from: number, to: number, text: string, kind: string) {
    const joins = kind !== "" && (kind === this.#last || (kind === "space" && this.#last === "word"));
    if (!joins) this.#past.push(this.text);
    this.#last = kind;
    this.#future = [];
    this.text = this.text.slice(0, from) + text + this.text.slice(to);
    this.at = from + text.length;
    this.anchor = undefined;
  }
  #range = () => (this.anchor === undefined || this.anchor === this.at ? undefined : ([Math.min(this.at, this.anchor), Math.max(this.at, this.anchor)] as const));
  insert(text: string, kind: string) {
    const range = this.#range();
    if (range) this.#last = "";
    this.#put(...(range ?? [this.at, this.at]), text, kind);
  }
  erase(by: 1 | -1) {
    const range = this.#range();
    const kind = by < 0 ? "backspace" : "delete";
    if (range) this.#last = "";
    if (range) return this.#put(...range, "", kind);
    const to = this.#next(by);
    if (to !== this.at) this.#put(Math.min(to, this.at), Math.max(to, this.at), "", kind);
  }
  move(by: 1 | -1, select: boolean) {
    const range = this.#range();
    const before = this.at;
    if (select) {
      this.anchor = range ? this.anchor : this.at;
      this.at = this.#next(by);
    } else {
      this.at = range ? range[by < 0 ? 0 : 1] : this.#next(by);
      this.anchor = undefined;
    }
    if (this.at !== before || range) this.#last = "";
  }
  step(by: "undo" | "redo") {
    const [from, to] = by === "undo" ? [this.#past, this.#future] : [this.#future, this.#past];
    const text = from.pop();
    if (text !== undefined) {
      to.push(this.text);
      this.text = text;
    }
    this.#last = "";
    this.at = this.text.length;
    this.anchor = undefined;
  }
}

/** The same numbers every time for the same seed. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const LETTERS = ["a", "b", "Z", "é", "e\u0301", "日", "本", "🎉", "ß", "?"];
const PASTES = ["two words", "日本語\n🎉 done", "👨‍👩‍👧 family", "e\u0301e\u0301", "a\r\nb\r\nc", "x".repeat(300), "long line of words ".repeat(400)];

it.each([1, 2, 3, 4, 5, 6])("random edits end up on disk exactly as in a simple model (seed %i)", { timeout: 120_000 }, async (seed) => {
  const { t, dir } = await open([note(1, "")], { columns: SIZES[seed % 3]![0], rows: SIZES[seed % 3]![1] });
  const next = random(seed);
  const pick = <T>(from: readonly T[]) => from[Math.floor(next() * from.length)]!;
  const model = new Model();
  const done: string[] = [];
  await t.press("e");
  for (let round = 0; round < 6; round++) {
    for (let i = 0; i < 40; i++) {
      const roll = next();
      let key: string;
      if (roll < 0.4) model.insert((key = pick(LETTERS)), "word");
      else if (roll < 0.5) model.insert((key = " "), "space");
      else if (roll < 0.55) model.insert("\n", ""), (key = KEY.enter);
      else if (roll < 0.6) model.insert((key = pick(PASTES)).replaceAll("\r\n", "\n"), ""), (key = pasted(key));
      else if (roll < 0.7) model.erase(-1), (key = KEY.backspace);
      else if (roll < 0.74) model.erase(1), (key = DELETE);
      else if (roll < 0.82) model.move(-1, false), (key = KEY.left);
      else if (roll < 0.85) model.move(1, false), (key = KEY.right);
      else if (roll < 0.9) model.move(-1, true), (key = SHIFT.left);
      else if (roll < 0.92) model.move(1, true), (key = SHIFT.right);
      else if (roll < 0.97) model.step("undo"), (key = CTRL.z + CTRL.end);
      else model.step("redo"), (key = CTRL.y + CTRL.end);
      done.push(key);
      await t.press(key);
    }
    await t.waitFor(/Note · saved/);
    await expect.poll(() => body(dir), { timeout: 10_000, message: JSON.stringify(done.slice(-60)) }).toBe(model.text);
  }
  await t.press(KEY.ctrlC);
  await t.result;
  expect(body(dir)).toBe(model.text);
});

describe("line endings the editor can't hold", () => {
  const CASES = [
    ["Windows ones", "one\r\ntwo\r\n", "Xone\r\ntwo\r\n"],
    ["old Mac ones", "one\rtwo\r", "Xone\rtwo\r"],
    ["mixed ones", "one\ntwo\r\nthree\rfour", "Xone\ntwo\r\nthree\rfour"],
  ] as const;
  it.each(CASES)("%s stay as they were in the lines that weren't edited", async (_, before, after) => {
    const { t, dir } = await open([note(1, before)]);
    await t.press("e", "X", KEY.escape);
    await t.waitFor("tab next pane");
    await t.press("q");
    await t.result;
    expect(body(dir)).toBe(after);
  });

  it("aren't a change by themselves once an edit is undone", async () => {
    const { t, dir } = await open([note(1, "one\r\ntwo")]);
    const [before] = saved(dir);
    await t.press("e", "X", CTRL.z, KEY.escape);
    await t.waitFor("tab next pane");
    await t.press("q");
    await t.result;
    expect(saved(dir)).toEqual([before]);
  });

  it("a new line in a note with Windows ones is one too", async () => {
    const { t, dir } = await open([note(1, "one\r\ntwo")]);
    await t.press("e", "a", KEY.enter, KEY.ctrlC);
    await t.result;
    expect(body(dir)).toBe("a\r\none\r\ntwo");
  });
});

it("pastes what was just cut, also before the clipboard tool is done", async () => {
  const { t, dir, bin, clipboard } = await open([note(1, "new")]);
  await writeFile(clipboard, "old");
  for (const tool of ["pbcopy", "wl-copy"]) await writeFile(join(bin, tool), `#!/bin/sh\n/bin/sleep 0.5\n/bin/cat > '${clipboard}'\n`, { mode: 0o755 });
  await t.press("e", CTRL.a, CTRL.x, CTRL.v, KEY.ctrlC);
  await t.result;
  expect(body(dir)).toBe("new");
});
