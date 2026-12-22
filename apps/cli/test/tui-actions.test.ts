import { access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { fakeEditor } from "./edit-scenarios.js";
import { quill, seed, tempDir, with02Keys } from "./helpers.js";
import { note } from "./scenarios.js";
import { KEY, terminal, type TerminalOptions } from "./terminal.js";

/** `quill` with no arguments on a terminal over `notes`; `stored()` reads the notes back, newest edit first. */
async function tui(notes: Note[], options: TerminalOptions = {}) {
  const dir = await tempDir();
  seed(dir, notes);
  const t = await terminal(["--classic"], { ...options, env: { NOTE_DIR: dir, ...options.env } });
  const stored = async (): Promise<Note[]> => with02Keys(JSON.parse((await quill(["list", "--json"], { env: { NOTE_DIR: dir } })).stdout));
  return Object.assign(t, { dir, stored });
}

const groceries = note({ id: "aaaaa1", title: "Groceries", body: "milk", updatedAt: "2026-03-03T10:00:00.000Z" });
const standup = note({ id: "bbbbb2", title: "Standup notes", body: "ship the TUI", updatedAt: "2026-03-02T10:00:00.000Z" });
const trip = note({ id: "ccccc3", title: "Trip", body: "pack", updatedAt: "2026-03-01T10:00:00.000Z" });

describe("d in the TUI", () => {
  it("asks with the title, deletes on the verb, says so in the footer and selects the next note", async () => {
    const t = await tui([groceries, standup, trip]);
    await t.waitFor("› Groceries");
    await t.press("j");
    await t.waitFor("› Standup notes");

    await t.press("d");
    const question = await t.waitFor('Delete "Standup notes"?');
    expect(question).toContain("You can restore it for 30 days.");
    expect(question).toContain("Delete note");
    await t.press(KEY.up, KEY.enter);

    const after = await t.waitFor("✓ Deleted bbbbb2  Standup notes");
    expect(after).toContain("› Trip");
    expect(after).not.toContain("› Standup");
    expect((await t.stored()).map((n) => n.id)).toEqual(["aaaaa1", "ccccc3"]);

    await t.press("q");
    expect(await t.result).toEqual({ code: 0, stdout: "", stderr: "" });
  });

  it("y deletes straight away; deleting the last note selects the one above it", async () => {
    const t = await tui([groceries, standup]);
    await t.waitFor("› Groceries");
    await t.press("G", "d");
    await t.waitFor('Delete "Standup notes"?');
    await t.press("y");
    expect(await t.waitFor("✓ Deleted bbbbb2")).toContain("› Groceries");
    await t.press("q");
    await t.result;
  });

  it.each([
    ["n", "n"],
    ["Esc", KEY.escape],
    ["Enter on Cancel", KEY.enter],
    ["Ctrl+C", KEY.ctrlC],
  ])("%s cancels: nothing is deleted and the list is back", async (_, key) => {
    const t = await tui([groceries, standup]);
    await t.waitFor("› Groceries");
    await t.press("d");
    await t.waitFor('Delete "Groceries"?');

    await t.press(key);
    const back = await t.waitFor("n new · e edit · d delete");
    expect(back).toContain("› Groceries");
    expect(back).not.toContain("Delete note");
    expect((await t.stored()).map((n) => n.id)).toEqual(["aaaaa1", "bbbbb2"]);

    await t.press("q");
    expect((await t.result).code).toBe(0);
  });

  it("does nothing in an empty notebook", async () => {
    const t = await tui([]);
    await t.waitFor("No notes yet.");
    await t.press("d", "e");
    expect(t.screen()).toContain("No notes yet.");
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });
});

describe("n in the TUI", () => {
  it("writes a note in a text box: title, then a one-line body; it's saved, selected and confirmed", async () => {
    const t = await tui([groceries, standup]);
    await t.waitFor("› Groceries");
    await t.press("j", "n");

    const form = await t.waitFor("Title");
    expect(form).toContain("Enter next · Esc cancel");
    await t.press("Call ", "mum", KEY.enter);
    await t.waitFor("Body (optional)");
    await t.press("about Sunday", KEY.enter);

    const after = await t.waitFor(/✓ Saved \w{6} {2}Call mum/);
    expect(after).toContain("› Call mum");
    expect(after).toContain("about Sunday");
    const saved = await t.stored();
    expect(saved).toHaveLength(3);
    expect(saved.find((n) => n.title === "Call mum")).toMatchObject({ body: "about Sunday", tags: [] });

    await t.press("q");
    expect(await t.result).toEqual({ code: 0, stdout: "", stderr: "" });
  });

  it("works in an empty notebook, and the empty state gives way to the new note", async () => {
    const t = await tui([]);
    await t.waitFor("No notes yet.");
    await t.press("n");
    await t.waitFor("Title");
    await t.press("First", KEY.enter, KEY.enter);
    const after = await t.waitFor("› First");
    expect(after).not.toContain("No notes yet.");
    await t.press("q");
    await t.result;
  });

  it("an empty title is an inline error under the field, and nothing is saved", async () => {
    const t = await tui([groceries]);
    await t.waitFor("› Groceries");
    await t.press("n");
    await t.waitFor("Title");
    await t.press("  ", KEY.enter);
    const error = await t.waitFor("✗ A note needs a title.");
    expect(error).toContain("Type one, or press Esc to cancel.");
    await t.press("x");
    expect(await t.waitFor(/Title\n.*x/)).not.toContain("A note needs a title.");
    await t.press(KEY.escape);
    await t.waitFor("› Groceries");
    expect(await t.stored()).toHaveLength(1);
    await t.press("q");
    await t.result;
  });

  it.each([
    ["Esc on the title", [KEY.escape]],
    ["Esc on the body", ["Half", KEY.enter, KEY.escape]],
    ["Ctrl+C", ["Half", KEY.ctrlC]],
  ])("%s cancels: nothing is saved and the list is back", async (_, keys) => {
    const t = await tui([groceries]);
    await t.waitFor("› Groceries");
    await t.press("n");
    await t.waitFor("Title");
    await t.press(...keys);
    expect(await t.waitFor("n new · e edit")).toContain("› Groceries");
    expect(await t.stored()).toEqual([groceries]);
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });

  it("typing q, j or d in the box is text, not a command", async () => {
    const t = await tui([groceries]);
    await t.waitFor("› Groceries");
    await t.press("n");
    await t.waitFor("Title");
    await t.press("q", "j", "d", "n", "e");
    await t.waitFor("qjdne");
    await t.press(KEY.enter, KEY.enter);
    await t.waitFor("✓ Saved");
    expect((await t.stored()).map((n) => n.title)).toContain("qjdne");
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });

  it("a title over the limit fails in the footer with ✗ and two lines; the list is unchanged", async () => {
    const t = await tui([groceries]);
    await t.waitFor("› Groceries");
    await t.press("n");
    await t.waitFor("Title");
    await t.press("x".repeat(201), KEY.enter, KEY.enter);
    const screen = await t.waitFor("✗");
    const lines = screen.split("\n");
    const cross = lines.findIndex((l) => l.includes("✗"));
    expect(lines[cross + 1]?.trim()).not.toBe("");
    expect(screen).toContain("› Groceries");
    expect(await t.stored()).toEqual([groceries]);
    await t.press("j");
    await t.waitFor("n new · e edit");
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });
});

describe("footer feedback", () => {
  const many = Array.from({ length: 30 }, (_, i) =>
    note({ id: `n${String(i).padStart(5, "0")}`, title: `Note ${i + 1}`, updatedAt: new Date(Date.UTC(2026, 0, 1) - i * 60_000).toISOString() }),
  );

  it("a two-line error fits: the screen keeps its height and the list doesn't move", async () => {
    const t = await tui(many, { rows: 12 });
    const before = await t.waitFor("› Note 1");
    const rowOf = (screen: string, text: string) => screen.split("\n").findIndex((l) => l.includes(text));
    expect(before.split("\n").length).toBeLessThanOrEqual(12);

    await t.press("n");
    await t.waitFor("Title");
    await t.press("x".repeat(201), KEY.enter, KEY.enter);
    const error = await t.waitFor("✗");

    const lines = error.split("\n");
    expect(lines.length).toBeLessThanOrEqual(12);
    // The ✗ takes the key hints' row, right under the rule, and its hint goes on the
    // spare bottom row the notes never use.
    const cross = rowOf(error, "✗");
    expect(rowOf(before, "n new")).toBe(cross);
    expect(cross + 1).toBe(lines.length - 1);
    expect(lines[cross + 1]).toContain("Shorten the first line.");
    expect(lines[cross - 1]).toMatch(/^ {2}─+$/);
    expect(lines.slice(0, cross)).toEqual(before.split("\n").slice(0, cross));
    await t.press("q");
    await t.result;
  });

  it("✓ gives way to the key hints after a moment", async () => {
    const t = await tui([groceries, standup]);
    await t.waitFor("› Groceries");
    await t.press("d", "y");
    await t.waitFor("✓ Deleted aaaaa1  Groceries");
    expect(t.screen()).not.toContain("n new");
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(await t.waitFor("n new · e edit")).not.toContain("✓");
    await t.press("q");
    await t.result;
  });
});

describe("e in the TUI", () => {
  /** Waits for a file the fake editor writes, failing after 2s. */
  async function fileAppears(path: string): Promise<void> {
    const deadline = Date.now() + 2000;
    for (;;) {
      try {
        return await access(path);
      } catch {
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${path}`);
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }
  }

  it("hands the terminal to the editor, saves, and comes back with the note selected and ✓ in the footer", async () => {
    const seen = join(await tempDir(), "seen.md");
    const go = `${seen}.go`;
    const t = await tui([groceries, standup, trip], {
      env: {
        EDITOR: fakeEditor("write"),
        FAKE_EDITOR_TEXT: "---\ntitle: Standup, Monday\ntags: work\n---\n\nship search\n",
        FAKE_EDITOR_SEEN: seen,
        FAKE_EDITOR_WAIT: go,
      },
    });
    await t.waitFor("› Groceries");
    await t.press("j", "e");

    // While the editor is open, quill draws nothing: the browser is unmounted,
    // so Ink has left the alternate screen and raw mode, and stops reading keys.
    await fileAppears(`${seen}.path`);
    expect(t.mounted()).toBe(0);
    expect(await readFile(seen, "utf8")).toBe("---\ntitle: Standup notes\ntags: \n---\n\nship the TUI\n");
    await writeFile(go, "");

    const after = await t.waitFor("✓ Saved bbbbb2  Standup, Monday");
    expect(t.mounted()).toBe(1);
    // The edit makes it the most recent note, so it moves to the top, still selected.
    expect(after).toMatch(/› Standup, Monday .*\n\s+Groceries/);
    expect(after).toContain("ship search");
    expect((await t.stored()).find((n) => n.id === "bbbbb2")).toMatchObject({ title: "Standup, Monday", body: "ship search", tags: ["work"] });

    await t.press("q");
    expect(await t.result).toEqual({ code: 0, stdout: "", stderr: "" });
  });

  it("an editor that changes nothing saves nothing and says so; the selection stays", async () => {
    const t = await tui([groceries, standup, trip], { env: { EDITOR: fakeEditor("keep") } });
    await t.waitFor("› Groceries");
    await t.press("G", "e");
    const after = await t.waitFor("No changes to ccccc3; nothing saved.");
    expect(after).toContain("› Trip");
    expect(await t.stored()).toEqual([groceries, standup, trip]);
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });

  it("an editor that fails is a two-line ✗ in the footer; the note is untouched and the next key clears it", async () => {
    const t = await tui([groceries, standup], { env: { EDITOR: fakeEditor("fail") } });
    await t.waitFor("› Groceries");
    await t.press("e");
    const error = await t.waitFor("✗ The editor exited with code 3.");
    expect(error).toContain("Nothing was saved; the note is as it was.");
    expect(error).toContain("› Groceries");
    expect(await t.stored()).toEqual([groceries, standup]);

    await t.press("j");
    expect(await t.waitFor("› Standup notes")).not.toContain("✗");
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });

  it("a search stays on after the editor, with the edited note selected", async () => {
    const t = await tui([groceries, standup, trip], { env: { EDITOR: fakeEditor("keep") } });
    await t.waitFor("› Groceries");
    await t.press("/", "trip", KEY.enter);
    await t.waitFor("› Trip");
    await t.press("e");
    const after = await t.waitFor("No changes to ccccc3");
    expect(after).toContain("› Trip");
    expect(after).not.toContain("Groceries");
    // The filter is still on: Esc clears it.
    await new Promise((resolve) => setTimeout(resolve, 1300));
    await t.waitFor("/ trip");
    await t.press(KEY.escape);
    expect(await t.waitFor("Groceries")).toContain("› Trip");
    await t.press("q");
    await t.result;
  });

  it("while typing a search, e is a letter in the query", async () => {
    const t = await tui([groceries, standup], { env: { EDITOR: fakeEditor("fail") } });
    await t.waitFor("› Groceries");
    await t.press("/", "e");
    expect(await t.waitFor("/ e")).not.toContain("✗");
    expect(t.mounted()).toBe(1);
    await t.press(KEY.ctrlC);
    expect((await t.result).code).toBe(0);
  });
});

it("keeps the keyboard while a question closes and its answer is carried out", async () => {
  const t = await tui([groceries, standup]);
  await t.waitFor("› Groceries");
  await t.press("d");
  await t.waitFor('Delete "Groceries"?');
  await t.press("y");
  await t.waitFor("✓ Deleted aaaaa1");
  await t.press("j");
  expect(t.released()).toBe(0);
  await t.press("q");
  await t.result;
});

describe("a new note that can't be saved", () => {
  it("is still there on the next n, so it can be fixed and saved", async () => {
    const t = await tui([groceries]);
    await t.waitFor("› Groceries");
    await t.press("n");
    await t.waitFor("Title");
    await t.press("x".repeat(201), KEY.enter);
    await t.waitFor("Body (optional)");
    await t.press("a thought worth keeping", KEY.enter);

    await t.waitFor("the limit is 200");
    await t.press("n");
    await t.waitFor("xxxxx▏");
    await t.press(KEY.backspace, KEY.enter);
    await t.waitFor("a thought worth keeping");
    await t.press(KEY.enter);
    await t.waitFor("✓ Saved");
    expect((await t.stored()).map((n) => n.body)).toContain("a thought worth keeping");
    await t.press("q");
    await t.result;
  });
});
