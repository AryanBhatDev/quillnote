import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { quill, tempDir } from "./helpers.js";
import { note } from "./scenarios.js";
import { KEY, terminal, type TerminalOptions } from "./terminal.js";

/** A notes folder holding `notes` (as notes.json), and the env pointing quill at it. */
async function notebook(notes: Note[]): Promise<Record<string, string>> {
  const dir = await tempDir();
  await writeFile(join(dir, "notes.json"), JSON.stringify({ version: 1, notes }));
  return { NOTE_DIR: dir };
}

/** `quill` with no arguments on a terminal, over `notes`. */
async function tui(notes: Note[], options: TerminalOptions = {}) {
  const env = await notebook(notes);
  return terminal([], { ...options, env: { ...env, ...options.env } });
}

const groceries = note({
  id: "aaaaa1",
  title: "Groceries",
  body: "milk\neggs",
  tags: ["home"],
  updatedAt: "2026-03-02T10:00:00.000Z",
});
const standup = note({
  id: "bbbbb2",
  title: "Standup notes",
  body: "ship the TUI",
  tags: ["work"],
  updatedAt: "2026-03-01T10:00:00.000Z",
});

describe("quill with no arguments on a terminal", () => {
  it("shows the notes, most recently edited first, with the first one previewed and the keys footer", async () => {
    const t = await tui([standup, groceries]);

    const screen = await t.waitFor("Groceries");
    const lines = screen.split("\n");
    const groceriesRow = lines.findIndex((l) => l.includes("› Groceries"));
    const standupRow = lines.findIndex((l) => l.includes("Standup notes"));
    expect(groceriesRow).toBeGreaterThanOrEqual(0);
    expect(standupRow).toBeGreaterThan(groceriesRow);
    expect(screen).toContain("milk");
    expect(screen).toContain("eggs");
    expect(screen).not.toContain("ship the TUI");
    expect(screen).toContain("n new · e edit · d delete · / search · q quit");
  });

  it.each([
    ["q", "q"],
    ["Ctrl+C", KEY.ctrlC],
  ])("%s quits cleanly with exit code 0 and prints nothing", async (_, key) => {
    const t = await tui([groceries]);
    await t.waitFor("Groceries");

    await t.press(key);
    const result = await t.result;

    expect(result).toEqual({ code: 0, stdout: "", stderr: "" });
  });
});
