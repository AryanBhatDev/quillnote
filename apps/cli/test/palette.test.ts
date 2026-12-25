import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { COMMANDS } from "../src/app/commands.js";
import type { Note } from "../src/note.js";
import { openNotes } from "../src/store/notes.js";
import { displayWidth } from "../src/ui/format.js";
import { seed, tempDir } from "./helpers.js";
import { KEY, terminal, type TerminalOptions } from "./terminal.js";

const SIZES = [[80, 24], [100, 30], [120, 40]] as const;
const CTRL_K = "\x0b";
const F1 = "\x1bOP";

const note = (n: number, body = `Text of ${n}`): Note => {
  const at = new Date(Date.UTC(2026, 0, 1) - n * 60_000).toISOString();
  return { id: `n0000${n}`, title: `Title ${n}`, body, tags: [], createdAt: at, updatedAt: at };
};
/** quill with these notes, and clipboard tools that only touch a file of the test's own. */
async function open(notes: readonly Note[] = [note(1), note(2)], options: TerminalOptions = {}) {
  const dir = await tempDir();
  if (notes.length) seed(dir, notes);
  const bin = await tempDir();
  for (const tool of ["pbcopy", "wl-copy", "xclip", "xsel"]) await writeFile(join(bin, tool), `#!/bin/sh\n/bin/cat > '${join(bin, "clipboard")}'\n`, { mode: 0o755 });
  const t = await terminal([], { ...options, env: { NOTE_DIR: dir, PATH: bin, TMPDIR: bin, ...options.env } });
  await t.waitFor("quit");
  return { t, dir };
}
type Open = Awaited<ReturnType<typeof open>>["t"];
function saved(dir: string): Note[] {
  const store = openNotes(dir);
  try {
    return [...store.each()];
  } finally {
    store.close();
  }
}
/** What's inside the overlay's border, row by row. */
const inside = (t: Open) => {
  const rows = t.screen().split("\n");
  const first = rows.findIndex((row) => row.includes("┌"));
  const [left, right] = [rows[first]!.indexOf("┌"), rows[first]!.indexOf("┐")];
  return rows.slice(first + 1, rows.findIndex((row) => row.includes("└"))).map((row) => row.slice(left + 1, right));
};
/** The chosen row, whole. */
const chosenRow = (t: Open) => t.screen().split("\n").map((row) => /│ › (.*?) *│/.exec(row)?.[1]).find(Boolean);
const chosen = (t: Open) => chosenRow(t)?.split(/ {2,}/)[0];
const quit = async (t: Open) => {
  await t.press(KEY.ctrlC);
  expect((await t.result).code).toBe(0);
};

describe("the list of commands", () => {
  it("has a name and a description for each, and no key that means two things", () => {
    expect(new Set(COMMANDS.map(({ id }) => id)).size).toBe(COMMANDS.length);
    expect(new Set(COMMANDS.map(({ title }) => title)).size).toBe(COMMANDS.length);
    const seen = new Set<string>();
    for (const { id, title, description, keys, passes } of COMMANDS) {
      expect(title.trim(), id).toMatch(/^\p{Lu}/u);
      expect(description.trim(), id).toMatch(/^\p{Lu}.*\.$/u);
      for (const [context, names] of Object.entries(keys)) {
        for (const key of names) {
          expect(seen.has(`${context} ${key}`), `${id}: ${key} in ${context}`).toBe(false);
          if (!passes) seen.add(`${context} ${key}`);
        }
      }
    }
  });

  it.each([["the palette", CTRL_K], ["help", "?"]])("is all in %s, each found by its name", async (_, key) => {
    const { t } = await open();
    await t.press(key);
    for (const { title } of COMMANDS) {
      await t.press(title);
      expect(chosenRow(t), title).toContain(title);
      await t.press(KEY.ctrlU);
    }
    await quit(t);
  }, 30_000);
});

describe("the command palette", () => {
  it.each(SIZES)("%i×%i: ctrl+k opens it, letters filter it, and Enter runs what's chosen", async (columns, rows) => {
    const { t } = await open([note(1), note(2)], { columns, rows });
    await t.press(CTRL_K);
    await t.waitFor("Commands");
    expect(t.screen()).toMatch(/New note .* n │/);
    await t.press(..."edit");
    expect(chosen(t)).toBe("Edit note");
    for (const row of t.screen().replace(/\n$/, "").split("\n")) expect(displayWidth(row)).toBeLessThanOrEqual(columns);
    await t.press(KEY.enter);
    await t.waitFor("esc done");
    expect(t.screen()).not.toContain("Commands ─");
    await quit(t);
  });

  it("loses no key that comes with the one that opens or closes it", async () => {
    const { t, dir } = await open();
    await t.press(`${CTRL_K}edit note\rHello `);
    await t.waitFor("Hello Text of 1");
    await t.press(`${CTRL_K}xyz${CTRL_K}more `);
    await t.waitFor("Hello more Text of 1");
    await quit(t);
    expect(saved(dir).find(({ id }) => id === "n00001")?.body).toBe("Hello more Text of 1");
  });

  it("puts the obvious command first for one or two letters", async () => {
    const { t } = await open([note(1, "line\n".repeat(80)), note(2)]);
    await t.press(CTRL_K);
    const first: Record<string, string> = { n: "New note", e: "Edit note", d: "Delete note", c: "Copy note text", s: "Search notes", q: "Quit", h: "Help", nn: "New note", del: "Delete note", np: "Next pane", up: "Move up", top: "Go to the top", undo: "Undo", remove: "Delete note", exit: "Quit", find: "Search notes", "ctrl+z": "Bring back deleted note", "note del": "Delete note" };
    for (const [typed, title] of Object.entries(first)) {
      await t.press(typed);
      expect(chosen(t), typed).toBe(title);
      await t.press(KEY.ctrlU);
    }
    await t.press("zzzz");
    expect(t.screen()).toContain('No command matches "zzzz".');
    await quit(t);
  });

  it("has what was run last at the top", async () => {
    const { t } = await open();
    await t.press(CTRL_K, "bottom", KEY.enter);
    await t.waitFor("› Title 2");
    await t.press(CTRL_K);
    expect(chosen(t)).toBe("Go to the bottom");
    await quit(t);
  });

  it("says why a command can't be run, and stays open", async () => {
    const { t } = await open([]);
    await t.press(CTRL_K, "delete");
    expect(chosen(t)).toContain("Delete note");
    expect(t.screen()).toContain("No note is selected.");
    await t.press(KEY.enter);
    expect(chosen(t)).toContain("Delete note");
    await t.press(KEY.ctrlU, "undo");
    expect(t.screen()).toContain("Only while editing a note.");
    await t.press(KEY.enter);
    for (const [columns, rows] of [[40, 12], [30, 4]] as const) {
      t.resize(columns, rows);
      await t.press(KEY.enter);
      await t.waitFor("Only while editing");
    }
    t.resize(100, 30);
    await t.press(KEY.escape);
    await t.waitFor("No notes yet.");
    await quit(t);
  });

  it("asks before it deletes, also from the editor, whose text is saved first", async () => {
    const { t, dir } = await open();
    await t.press("e", "New ", CTRL_K, "delete", KEY.enter);
    await t.waitFor(/Delete .*Title 1/);
    await t.press(KEY.escape);
    await t.waitFor("› Title 1");
    await quit(t);
    expect(saved(dir)).toHaveLength(2);
    expect(saved(dir).find(({ id }) => id === "n00001")?.body).toBe("New Text of 1");
  });

  it("Esc gives back the editor with its text, cursor, selection and undo", async () => {
    const { t, dir } = await open([note(1, "one two")]);
    await t.press("e", KEY.right, KEY.right, KEY.right, "X");
    await t.press(CTRL_K, "abc", KEY.down, KEY.left, KEY.escape);
    await new Promise((resolve) => setTimeout(resolve, 60));
    await t.press("Y");
    await t.waitFor("oneXY two");
    await t.press("\x1b[1;2D", CTRL_K, "q", CTRL_K, "Z");
    await t.waitFor("oneXZ two");
    await t.press("\x14", CTRL_K, CTRL_K, "In title ");
    await quit(t);
    expect(saved(dir)[0]).toMatchObject({ body: "oneXZ two", title: expect.stringContaining("In title ") });
  });

  it("quits when Quit is chosen, where ctrl+c would copy what's selected", async () => {
    const { t, dir } = await open();
    await t.press("e", "New ", "\x01", CTRL_K, "copy");
    expect(chosen(t)).toBe("Copy the selected text");
    await t.press(KEY.enter);
    await t.waitFor("Copied the selected text");
    await t.press(CTRL_K, "quit", KEY.enter);
    expect((await t.result).code).toBe(0);
    expect(saved(dir).find(({ id }) => id === "n00001")?.body).toBe("New Text of 1");
  });

  it("Esc gives back a search that's being typed", async () => {
    const { t } = await open();
    await t.press("/", "Titl", CTRL_K, "abc", CTRL_K, "e 2");
    await t.waitFor("/ Title 2");
    await quit(t);
  });

  it("works however the terminal sends the keys", async () => {
    const { t } = await open();
    await t.press("\x1b[107;5u");
    await t.waitFor("Commands");
    await t.press("\x1b[107;5u");
    expect(t.screen()).not.toContain("Commands ─");
    for (const mark of ["\x1b[47:63;2u", "\x1b[63u", "\x1b[27;2;63~", "?"]) {
      await t.press(mark);
      expect(t.screen(), JSON.stringify(mark)).toContain("Help ─");
      await t.press(F1);
      expect(t.screen(), JSON.stringify(mark)).not.toContain("Help ─");
    }
    await quit(t);
  });

  it("fits any size, also when that changes while it's open", async () => {
    const { t } = await open();
    await t.press("e", CTRL_K);
    for (const [columns, rows] of [[80, 24], [40, 12], [30, 8], [20, 5], [10, 3], [3, 2], [1, 1], [120, 40], [80, 24]] as const) {
      t.resize(columns, rows);
      await t.press(KEY.down);
      for (const row of t.screen().replace(/\n$/, "").split("\n")) expect(displayWidth(row)).toBeLessThanOrEqual(columns);
      if (columns >= 20) expect(t.screen(), `${columns}×${rows}`).toContain("›");
    }
    await t.press(KEY.pageDown, KEY.pageDown, KEY.pageDown, KEY.pageDown, KEY.pageDown);
    expect(chosen(t)).toBeTruthy();
    await t.press(CTRL_K, "Still ");
    await t.waitFor("Still Text of 1");
    await quit(t);
  });

  it("covers what's under it, and needs no colour", async () => {
    for (const env of [{ NO_COLOR: "1" }, { NO_COLOR: undefined, FORCE_COLOR: "1" }]) {
      const { t } = await open([note(1, "W".repeat(4000))], { env });
      await t.press(CTRL_K);
      expect(inside(t).length).toBeGreaterThan(10);
      expect(inside(t).join("")).not.toContain("WW");
      expect(chosen(t)).toBeTruthy();
      await quit(t);
    }
  });
});

describe("help", () => {
  it.each(SIZES)("%i×%i: ? explains the screen, and can be searched by word or key", async (columns, rows) => {
    const { t } = await open([note(1)], { columns, rows });
    await t.press("?");
    await t.waitFor("Help");
    expect(t.screen()).toContain("Here: the list of notes");
    await t.press("undo");
    expect(chosenRow(t)).toMatch(/ctrl\+z\s+Undo/);
    await t.press(KEY.ctrlU, "shift+tab");
    expect(chosenRow(t)).toContain("Previous pane");
    await t.press(KEY.ctrlU, "?");
    expect(chosenRow(t)).toContain("Help");
    await t.press(KEY.escape);
    await t.waitFor("› Title 1");
    expect(t.screen()).not.toContain("Help ─");
    await quit(t);
  });

  it("? is text in the editor, the title and a search, where F1 opens help", async () => {
    const { t, dir } = await open([note(1)]);
    await t.press("e", "?", F1);
    await t.waitFor("Here: the editor");
    expect(t.screen()).toMatch(/ctrl\+z +Undo/);
    await t.press(F1, "!", "\x14", "?");
    await t.press("\r", CTRL_K, "stop editing", KEY.enter, "/", "?");
    await t.waitFor("/ ?");
    await quit(t);
    expect(saved(dir)[0]).toMatchObject({ body: "?!Text of 1", title: "?Title 1" });
  });
});
