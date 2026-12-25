import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { openNotes } from "../src/store/notes.js";
import { openSearcher, type Results } from "../src/store/searcher.js";
import { displayWidth } from "../src/ui/format.js";
import { seed, tempDir } from "./helpers.js";
import { putInNotebooks } from "./notebooks.js";
import { KEY, terminal, type TerminalOptions } from "./terminal.js";

const CTRL_K = "\x0b";
const CTRL_P = "\x10";
const F1 = "\x1bOP";

const note = (n: number, title: string, body = `Text of ${title}`, tags: string[] = []): Note => {
  const at = new Date(Date.UTC(2026, 0, 1) - n * 60_000).toISOString();
  return { id: `n0000${n}`, title, body, tags, createdAt: at, updatedAt: at };
};
const NOTES = [note(1, "Alpha"), note(2, "Beta", "a zebra lives here"), note(3, "Gamma", "third", ["animals"])];

async function open(notes: readonly Note[] = NOTES, options: TerminalOptions = {}) {
  const dir = await tempDir();
  if (notes.length) seed(dir, notes);
  const t = await terminal([], { ...options, env: { NOTE_DIR: dir, ...options.env } });
  await t.waitFor("quit");
  return { t, dir };
}
type Open = Awaited<ReturnType<typeof open>>["t"];
const chosen = (t: Open) => t.screen().split("\n").map((row) => /│ › (.*?) *│/.exec(row)?.[1]).find(Boolean)?.split(/ {2,}/)[0];
const isOpen = (t: Open) => t.screen().includes("Go to note ─");
const closed = async (t: Open) => expect.poll(() => isOpen(t)).toBe(false);
const quit = async (t: Open) => {
  await t.press(KEY.ctrlC);
  expect((await t.result).code).toBe(0);
};
const saved = (dir: string) => {
  const store = openNotes(dir);
  try {
    return [...store.each()];
  } finally {
    store.close();
  }
};

describe("the finder", () => {
  it.each([[80, 24], [100, 30], [120, 40]] as const)("%i×%i: ctrl+p lists every note, typing finds one, and Enter shows it", async (columns, rows) => {
    const { t } = await open(NOTES, { columns, rows });
    await t.press(CTRL_P);
    await t.waitFor("Go to note");
    expect(chosen(t)).toBe("Alpha");
    await t.press(..."gam");
    await expect.poll(() => chosen(t)).toBe("Gamma");
    for (const row of t.screen().replace(/\n$/, "").split("\n")) expect(displayWidth(row)).toBeLessThanOrEqual(columns);
    await t.press(KEY.enter);
    await closed(t);
    await t.waitFor("third");
    expect(t.screen()).toContain("› Gamma");
    await quit(t);
  });

  it("finds by text and by tag, and says so when nothing matches", async () => {
    const { t } = await open();
    await t.press(CTRL_P, "zebra");
    await expect.poll(() => chosen(t)).toBe("Beta");
    await t.press(KEY.ctrlU, "animals");
    await expect.poll(() => chosen(t)).toBe("Gamma");
    await t.press(KEY.ctrlU, "qqqq");
    await t.waitFor('No note matches "qqqq".');
    await t.press(KEY.enter);
    expect(isOpen(t)).toBe(true);
    await t.press(KEY.escape);
    await closed(t);
    await quit(t);
  });

  it("waits for the matches when Enter comes with the letters", async () => {
    const { t } = await open();
    await t.press(`${CTRL_P}gamma\r`);
    await closed(t);
    await t.waitFor("third");
    await quit(t);
  });

  it("goes to a note outside the chosen notebook, and ends a search that doesn't have it", async () => {
    const { t, dir } = await open();
    putInNotebooks(dir, { Work: ["n00001"] });
    await quit(t);
    const again = await terminal([], { env: { NOTE_DIR: dir } });
    await again.waitFor("Work");
    // Recent, Favorites and Archive are above it.
    await again.press("h", "j", "j", "j", "j", "j", "l");
    await again.waitFor(/Notes · Work +1\/1/);
    await again.press("/", ..."alpha", KEY.enter, CTRL_P, ..."beta");
    await expect.poll(() => chosen(again)).toBe("Beta");
    await again.press(KEY.enter);
    await closed(again);
    await again.waitFor(/Notes +2\/3/);
    expect(again.screen()).toContain("a zebra lives here");
    await quit(again);
  });

  it("from the editor, saves the text first, and Esc goes on editing", async () => {
    const { t, dir } = await open();
    await t.press("e", "New ", CTRL_P, KEY.escape);
    await closed(t);
    await new Promise((resolve) => setTimeout(resolve, 60));
    await t.press("more ");
    await t.waitFor("New more Text of Alpha");
    await t.press(CTRL_P, "gamma");
    await expect.poll(() => chosen(t)).toBe("Gamma");
    await t.press(KEY.enter);
    await closed(t);
    await t.waitFor("third");
    // The save ends after the jump, and must not take the user back.
    await expect.poll(() => saved(dir).find(({ id }) => id === "n00001")?.body).toBe("New more Text of Alpha");
    expect(t.screen()).toContain("› Gamma");
    await quit(t);
  });

  it("changes places with the commands and help", async () => {
    const { t } = await open();
    await t.press(CTRL_P, "gam", CTRL_K);
    await t.waitFor("Commands ─");
    await t.press("go to note", KEY.enter);
    await t.waitFor("Go to note ─");
    await t.press(F1);
    await t.waitFor("Help ─");
    await t.press(CTRL_P);
    await t.waitFor("Go to note ─");
    await t.press(CTRL_P);
    await closed(t);
    await quit(t);
  });

  it("says when a note was deleted by another program", async () => {
    const { t, dir } = await open();
    await t.press(CTRL_P, KEY.down);
    const store = openNotes(dir);
    store.trash(["n00002"]);
    store.close();
    await t.press(KEY.enter);
    await t.waitFor("n00002 was deleted by another program");
    await quit(t);
  });

  it("leaves the way out of a search in the footer", async () => {
    for (const [columns, rows] of [[80, 24], [120, 40]] as const) {
      const { t } = await open(NOTES, { columns, rows });
      await t.press("/", ..."a", KEY.enter);
      await t.waitFor("esc clear");
      await quit(t);
    }
  });

  it("fits any size, and has something to say without notes", async () => {
    const { t } = await open([]);
    await t.press(CTRL_P);
    await t.waitFor("No notes yet.");
    for (const [columns, rows] of [[40, 12], [20, 5], [3, 2], [1, 1], [80, 24]] as const) {
      t.resize(columns, rows);
      await t.press(KEY.down, KEY.enter);
      for (const row of t.screen().replace(/\n$/, "").split("\n")) expect(displayWidth(row)).toBeLessThanOrEqual(columns);
    }
    await quit(t);
  });
});

it("a search by the list and one by the finder both get their results", async () => {
  const dir = await tempDir();
  seed(dir, NOTES);
  const searcher = openSearcher(dir);
  try {
    const old: string[] = [];
    const ask = (query: string, asker: "list" | "finder") => new Promise<Results>((resolve) => searcher.search(query, undefined, resolve, asker));
    searcher.search("beta", undefined, () => old.push("beta"), "finder");
    const [list, finder] = await Promise.all([ask("alpha", "list"), ask("gamma", "finder")]);
    expect([list, finder].map(({ hits }) => hits[0]?.note.title)).toEqual(["Alpha", "Gamma"]);
    expect(old).toEqual([]);
  } finally {
    await searcher.close();
  }
});
