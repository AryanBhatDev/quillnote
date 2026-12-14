import { chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { osc52 } from "../src/clipboard.js";
import type { Note } from "../src/note.js";
import { timeAgo, wrapLines } from "../src/ui/format.js";
import { tempDir } from "./helpers.js";
import { note } from "./scenarios.js";
import { KEY, terminal, type TerminalOptions } from "./terminal.js";

async function tui(notes: Note[], options: TerminalOptions = {}) {
  const dir = await tempDir();
  await writeFile(join(dir, "notes.json"), JSON.stringify({ version: 1, notes }));
  return { dir, t: await terminal([], { ...options, env: { NOTE_DIR: dir, ...options.env } }) };
}

const long = note({
  id: "aaaaa1",
  title: "Meeting notes",
  body: Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join("\n"),
  updatedAt: "2026-03-02T10:00:00.000Z",
});

describe("timeAgo", () => {
  const now = Date.parse("2026-12-15T12:00:00.000Z");
  const ago = (ms: number) => timeAgo(new Date(now - ms).toISOString(), now);
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  it.each([
    [10_000, "just now"],
    [5 * MIN, "5m"],
    [3 * HOUR, "3h"],
    [2 * DAY, "2d"],
    [7 * DAY, "1w"],
    [20 * DAY, "2w"],
    [95 * DAY, "3mo"],
    [400 * DAY, "1y"],
  ])("%i ms ago is %s", (ms, text) => {
    expect(ago(ms)).toBe(text);
  });

  it("a date in the future is just now; a broken one is blank", () => {
    expect(ago(-5 * MIN)).toBe("just now");
    expect(timeAgo("not a date", now)).toBe("");
  });
});

describe("wrapLines", () => {
  it("breaks at newlines and at the last space that fits, keeping where each line starts", () => {
    expect(wrapLines("one two three\nfour", 8)).toEqual([
      { text: "one two", start: 0 },
      { text: "three", start: 8 },
      { text: "four", start: 14 },
    ]);
  });

  it("cuts a word longer than the line, keeps blank lines, and counts emoji as two columns", () => {
    expect(wrapLines("abcdefgh", 3).map((l) => l.text)).toEqual(["abc", "def", "gh"]);
    expect(wrapLines("a\n\nb", 5).map((l) => l.text)).toEqual(["a", "", "b"]);
    expect(wrapLines("🛒🛒🛒", 4).map((l) => l.text)).toEqual(["🛒🛒", "🛒"]);
  });
});

describe("the browser frame", () => {
  it("shows the notes folder and count on top, each note's age, and a line between the list and the preview", async () => {
    const empty = note({ id: "bbbbb2", title: "Book review", body: "", updatedAt: new Date().toISOString() });
    const { t } = await tui([empty, long], { env: { HOME: "/nowhere" } });
    const screen = await t.waitFor("› Book review");
    const lines = screen.split("\n");

    expect(lines[0]).toMatch(/^ {2}\S+.* 2 notes$/);
    expect(lines[1]).toMatch(/^ {2}─+$/);
    expect(screen).toMatch(/› Book review +just now │ {2}Book review/);
    expect(screen).toMatch(/ {4}Meeting notes +\S+ │/);
    expect(screen).toContain("No body yet. Press e to edit.");
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });
});

describe("a note longer than the screen", () => {
  it("J/K and Shift+↓/↑ scroll the preview; moving to another note starts it at the top", async () => {
    const other = note({ id: "ccccc3", title: "Other", body: "short", updatedAt: "2026-03-01T10:00:00.000Z" });
    const { t } = await tui([long, other], { rows: 20 });
    let screen = await t.waitFor("› Meeting notes");
    expect(screen).toContain("line 1\n");
    expect(screen).toMatch(/↓ \d+ more lines · J K scroll · y copy/);
    expect(screen).not.toContain("line 40");

    await t.press("J", "J", "J");
    screen = await t.waitFor(/│ {2}line 4 *\n/);
    expect(screen).not.toMatch(/│ {2}line 3 *\n/);
    expect(screen).toContain("↑ ↓");

    await t.press("\u001b[1;2B");
    await t.waitFor(/│ {2}line 5 *\n/);
    await t.press("K", "\u001b[1;2A");
    await t.waitFor(/│ {2}line 3 *\n/);

    // Past the end it stops on the last line.
    await t.press(...Array.from({ length: 60 }, () => "J"));
    screen = await t.waitFor("end of note");
    expect(screen).toContain("line 40");

    await t.press("j");
    await t.waitFor("› Other");
    await t.press("k");
    expect(await t.waitFor("› Meeting notes")).toMatch(/│ {2}line 1 *\n/);
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });
});

describe("y copies the selected note", () => {
  it("puts the whole body on the clipboard through the platform's tool", async () => {
    const bin = await tempDir();
    const clip = join(await tempDir(), "clip.txt");
    for (const tool of ["pbcopy", "wl-copy", "xclip", "xsel"]) {
      await writeFile(join(bin, tool), `#!/bin/sh\n/bin/cat > "$CLIP_FILE"\n`);
      await chmod(join(bin, tool), 0o755);
    }
    const { t } = await tui([long], { rows: 20, env: { PATH: bin, CLIP_FILE: clip, DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0" } });
    await t.waitFor("› Meeting notes");

    await t.press("y");
    await t.waitFor("✓ Copied aaaaa1  Meeting notes");
    expect(await readFile(clip, "utf8")).toBe(long.body);
    await t.press("q");
    const result = await t.result;
    expect(result.stdout).toBe("");
  });

  it("with no clipboard tool, asks the terminal to copy it (OSC 52)", async () => {
    const titleOnly = note({ id: "ddddd4", title: "Just a title", body: "" });
    const { t } = await tui([titleOnly], { env: { PATH: await tempDir(), DISPLAY: undefined, WAYLAND_DISPLAY: undefined } });
    await t.waitFor("› Just a title");

    await t.press("y");
    await t.waitFor("✓ Copied ddddd4  Just a title");
    await t.press(KEY.ctrlC);
    const result = await t.result;
    if (process.platform !== "win32") expect(result.stdout).toBe(osc52("Just a title"));
  });
});
