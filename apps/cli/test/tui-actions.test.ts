import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { tempDir } from "./helpers.js";
import { note } from "./scenarios.js";
import { KEY, terminal, type TerminalOptions } from "./terminal.js";

/** `quill` with no arguments on a terminal over `notes`; `stored()` reads notes.json back. */
async function tui(notes: Note[], options: TerminalOptions = {}) {
  const dir = await tempDir();
  await writeFile(join(dir, "notes.json"), JSON.stringify({ version: 1, notes }));
  const t = await terminal([], { ...options, env: { NOTE_DIR: dir, ...options.env } });
  const stored = async (): Promise<Note[]> => JSON.parse(await readFile(join(dir, "notes.json"), "utf8")).notes;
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
    expect(question).toContain("It can't be undone.");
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
