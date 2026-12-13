import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { displayWidth } from "../src/ui/format.js";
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

  it("↓/j and ↑/k move the selection and the preview follows; the ends stop it", async () => {
    const t = await tui([groceries, standup]);
    await t.waitFor("› Groceries");

    await t.press(KEY.down);
    expect(await t.waitFor("› Standup notes")).toContain("ship the TUI");
    await t.press("j");
    expect(await t.waitFor("› Standup notes")).not.toContain("milk");

    await t.press(KEY.up);
    expect(await t.waitFor("› Groceries")).toContain("milk");
    await t.press("k");
    expect(await t.waitFor("› Groceries")).not.toContain("ship the TUI");

    await t.press("j");
    await t.waitFor("› Standup notes");
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });

  describe("with 1,000 notes", () => {
    const many = Array.from({ length: 1000 }, (_, i) =>
      note({
        id: `n${String(i).padStart(5, "0")}`,
        title: `Note ${String(i + 1).padStart(4, "0")}`,
        body: `Body of note ${i + 1}`,
        updatedAt: new Date(Date.UTC(2026, 0, 1) - i * 60_000).toISOString(),
      }),
    );

    it("draws only the rows that fit, and scrolls to keep the selection on screen", async () => {
      const t = await tui(many, { rows: 20 });
      const first = await t.waitFor("› Note 0001");
      const rows = first.split("\n").filter((line) => /Note \d{4}/.test(line) && !line.includes("Body"));
      expect(rows.length).toBeLessThan(20);
      expect(first).not.toContain("Note 0040");

      await t.press(...Array.from({ length: 30 }, () => "j"));
      const scrolled = await t.waitFor("› Note 0031");
      expect(scrolled).toContain("Body of note 31");
      expect(scrolled).not.toContain("Note 0001");

      await t.press("q");
      expect((await t.result).code).toBe(0);
    });

    it("PgDn/PgUp move a screen at a time; G/End and g/Home jump to the ends", async () => {
      const t = await tui(many, { rows: 20 });
      await t.waitFor("› Note 0001");

      await t.press(KEY.pageDown);
      await t.waitFor(/› Note 00(1\d|2\d)/);
      await t.press(KEY.pageUp);
      await t.waitFor("› Note 0001");
      await t.press("G");
      expect(await t.waitFor("› Note 1000")).toContain("Body of note 1000");
      await t.press("g");
      await t.waitFor("› Note 0001");
      await t.press(KEY.end);
      await t.waitFor("› Note 1000");
      await t.press(KEY.home);
      await t.waitFor("› Note 0001");

      await t.press("q");
      expect((await t.result).code).toBe(0);
    });
  });

  it("narrow: the list and the preview stack in one column, and a resize redraws", async () => {
    const t = await tui([groceries, standup], { columns: 50, rows: 16 });
    const narrow = await t.waitFor("› Groceries");
    const lines = narrow.split("\n");
    const row = (text: string) => lines.findIndex((l) => l.includes(text));
    // Stacked: the preview's body sits below both list rows, each line starting at the margin.
    expect(row("milk")).toBeGreaterThan(row("Standup notes"));
    expect(lines[row("› Groceries")]?.startsWith("  › Groceries")).toBe(true);
    expect(lines[row("milk")]?.startsWith("  milk")).toBe(true);
    // The preview keeps its title and metadata above the body, with no gap left by the short list.
    expect(lines[row("Standup notes") + 1]).toBe("");
    expect(lines[row("Standup notes") + 2]).toBe("  Groceries");
    expect(lines[row("Standup notes") + 3]).toBe("  aaaaa1 · 2026-03-02 10:00 · #home");
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(50);

    // Wide again: the preview's title sits beside the list on the same line.
    t.resize(120, 16);
    await t.waitFor(/› Groceries {3,}Groceries/);

    t.resize(50, 16);
    await t.waitFor(/› Groceries *\n/);
    await t.press("q");
    expect((await t.result).code).toBe(0);
  });

  it("an empty notebook teaches how to write the first note", async () => {
    const t = await tui([]);
    const screen = await t.waitFor("No notes yet.");

    expect(screen).toContain('  Press n to write one, or run quill new "text".');
    expect(screen).toContain("q quit");
    await t.press("j", "q");
    expect((await t.result).code).toBe(0);
  });

  it("long titles are cut with … at the column edge; emoji, CJK and RTL keep the columns aligned", async () => {
    const long = note({ id: "aaaaa1", title: `${"A very long title ".repeat(10)}end`, updatedAt: "2026-03-04T00:00:00.000Z" });
    const emoji = note({ id: "bbbbb2", title: "🛒🛒 Groceries", updatedAt: "2026-03-03T00:00:00.000Z" });
    const cjk = note({ id: "ccccc3", title: "会议记录", updatedAt: "2026-03-02T00:00:00.000Z" });
    const rtl = note({ id: "ddddd4", title: "שלום עולם", updatedAt: "2026-03-01T00:00:00.000Z" });
    const t = await tui([long, emoji, cjk, rtl], { columns: 100 });
    const screen = await t.waitFor("› A very long");
    const lines = screen.split("\n");

    const first = lines.find((l) => l.includes("› A very long")) ?? "";
    expect(first).toMatch(/…\s+A very long/);
    expect(first).not.toContain("end");
    // The preview column starts at the same place on every row, whatever the list row holds.
    const previewColumn = displayWidth(/^.*?…\s+/.exec(first)?.[0] ?? "");
    for (const [title, preview] of [["🛒🛒 Groceries", "aaaaa1"], ["会议记录", ""], ["שלום עולם", ""]] as const) {
      const line = lines.find((l) => l.includes(title)) ?? "";
      expect(line.startsWith("    ")).toBe(true);
      if (preview) expect(displayWidth(line.slice(0, line.indexOf(preview)))).toBe(previewColumn);
    }
    await t.press("q");
  });
});

describe("quill with no arguments when not on a terminal", () => {
  it("prints the list, like quill list", async () => {
    const env = await notebook([standup, groceries]);
    const bare = await quill([], { env });
    const list = await quill(["list"], { env });

    expect(bare).toEqual(list);
    expect(bare.stdout).toContain("Groceries");
  });

  it("with stdout on a terminal but keys piped in, it still prints the list", async () => {
    const env = await notebook([groceries]);
    const result = await quill([], { env, isTTY: true });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Groceries");
  });
});

describe("quill with no arguments and a broken notes file", () => {
  it("shows the two-line error instead of opening the browser", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "notes.json"), "{ not json");
    const t = await terminal([], { env: { NOTE_DIR: dir } });
    const result = await t.result;

    expect(t.screen()).toBe("");
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`✗`);
    expect(result.stderr).toContain(join(dir, "notes.json"));
  });
});
