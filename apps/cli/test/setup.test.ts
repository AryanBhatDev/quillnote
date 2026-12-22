import { access, chmod, mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tempDir } from "./helpers.js";
import { KEY, terminal } from "./terminal.js";

const readConfig = async (home: string) =>
  JSON.parse(await readFile(join(home, ".config", "note", "config.json"), "utf8"));

describe("first-run setup on a terminal", () => {
  it("Enter through the defaults keeps JSON notes in ~/Notes and runs the command", async () => {
    const home = await tempDir();
    const t = await terminal(["new", "Buy milk"], { home });

    await t.waitFor("Where should quill keep your notes?");
    await t.press(KEY.enter);
    await t.waitFor("How should quill store your notes?");
    await t.press(KEY.enter);
    const result = await t.result;

    expect(result.code).toBe(0);
    expect(await readConfig(home)).toEqual({ dir: join(home, "Notes"), format: "json" });
    expect((await stat(join(home, "Notes"))).isDirectory()).toBe(true);
    expect(result.stdout).toMatch(/✓ Saved [a-z0-9]{6} {2}Buy milk/);
    const file = JSON.parse(await readFile(join(home, "Notes", "notes.json"), "utf8"));
    expect(file.notes.map((n: { title: string }) => n.title)).toEqual(["Buy milk"]);
  });

  it("Enter right behind an arrow chooses what the arrow moved to", async () => {
    const home = await tempDir();
    const t = await terminal(["new", "Buy milk"], { home });

    await t.waitFor("Where should quill keep your notes?");
    await t.press(KEY.down + KEY.enter);
    await t.waitFor("How should quill store your notes?");
    await t.press(KEY.down + KEY.enter);
    await t.result;

    expect(await readConfig(home)).toEqual({ dir: join(home, "Documents", "notes"), format: "sqlite" });
  });

  it("a typed path autocompletes folders as you type, and Tab takes the suggestion", async () => {
    const home = await tempDir();
    await mkdir(join(home, "projects", "quill-notes"), { recursive: true });
    await mkdir(join(home, "projects", "other"), { recursive: true });
    await mkdir(join(home, "pictures"), { recursive: true });
    const t = await terminal(["list"], { home });

    await t.waitFor("Where should quill keep your notes?");
    await t.press(KEY.down, KEY.down, KEY.down, KEY.enter);
    await t.waitFor("Type a folder");
    await t.press("~/pr");
    const suggested = await t.waitFor("~/projects/");
    expect(suggested).not.toContain("~/pictures/");
    await t.press(KEY.tab, "qu");
    await t.waitFor("› ~/projects/quill-notes/");
    await t.press(KEY.tab, KEY.enter);
    await t.waitFor("✓ Notes folder  ~/projects/quill-notes");
    await t.press(KEY.enter);
    const result = await t.result;

    expect(result.code).toBe(0);
    expect(await readConfig(home)).toEqual({ dir: join(home, "projects", "quill-notes"), format: "json" });
    expect(result.stdout).toContain("No notes yet.");
  });

  it("an unwritable folder is an inline error, and another folder recovers", async () => {
    const home = await tempDir();
    const locked = join(home, "locked");
    await mkdir(locked);
    await chmod(locked, 0o500);
    const t = await terminal(["new", "Buy milk"], { home });

    await t.waitFor("Where should quill keep your notes?");
    await t.press(KEY.down, KEY.down, KEY.down, KEY.enter);
    await t.waitFor("Type a folder");
    await t.press(`${locked}/notes`, KEY.enter);
    const failed = await t.waitFor(`✗ Can't write to ${locked}/notes.`);
    expect(failed).toContain("Pick a folder you can write to, or fix its permissions.");
    expect(failed).toContain("Where should quill keep your notes?");

    await t.press(KEY.ctrlU, "~/ok", KEY.enter);
    await t.waitFor("✓ Notes folder  ~/ok");
    expect(t.screen()).not.toContain("Can't write");
    await t.press(KEY.enter);
    const result = await t.result;
    await chmod(locked, 0o700);

    expect(result.code).toBe(0);
    expect(await readConfig(home)).toEqual({ dir: join(home, "ok"), format: "json" });
    expect(result.stdout).toMatch(/✓ Saved [a-z0-9]{6} {2}Buy milk/);
  });

  it("offers the current folder as a preset", async () => {
    const home = await tempDir();
    const cwd = join(home, "work");
    await mkdir(cwd);
    const t = await terminal(["list"], { home, cwd });

    const screen = await t.waitFor("This folder");
    expect(screen).toMatch(/This folder +~\/work/);
    await t.press(KEY.down, KEY.down, KEY.enter);
    await t.waitFor("✓ Notes folder  ~/work");
    await t.press(KEY.enter);

    expect((await t.result).code).toBe(0);
    expect((await readConfig(home)).dir).toBe(cwd);
  });

  it("explains JSON and SQLite in one line each, with JSON preselected", async () => {
    const t = await terminal(["list"]);
    await t.waitFor("Where should quill keep your notes?");
    await t.press(KEY.enter);

    const screen = await t.waitFor("How should quill store your notes?");
    expect(screen).toContain("› JSON    One notes.json file you can open, back up or sync with any tool");
    expect(screen).toContain("  SQLite  One notes.db file that stays fast as your notebook grows");
    await t.press(KEY.ctrlC);
    await t.result;
  });

  it("choosing SQLite keeps notes in notes.db", async () => {
    const home = await tempDir();
    const t = await terminal(["new", "Buy milk"], { home });
    await t.waitFor("Where should quill keep your notes?");
    await t.press(KEY.enter);
    await t.waitFor("How should quill store your notes?");
    await t.press(KEY.down, KEY.enter);
    const result = await t.result;

    expect(result.code).toBe(0);
    expect(await readConfig(home)).toEqual({ dir: join(home, "Notes"), format: "sqlite" });
    expect((await stat(join(home, "Notes", "notes.db"))).isFile()).toBe(true);
  });

  it.each([
    ["the folder question", [] as string[]],
    ["the typed path", [KEY.down, KEY.down, KEY.down, KEY.enter, "~/typed"]],
    ["the format question", [KEY.enter]],
  ])("Ctrl+C at %s exits without writing a config", async (_, keys) => {
    const home = await tempDir();
    const t = await terminal(["new", "Buy milk"], { home });
    await t.waitFor("Where should quill keep your notes?");
    await t.press(...keys);
    if (keys.length === 1) await t.waitFor("How should quill store your notes?");

    await t.press(KEY.ctrlC);
    const result = await t.result;

    expect(result.code).toBe(130);
    expect(result.stderr).toBe("  Setup cancelled. Nothing was saved.\n");
    expect(result.stdout).toBe("");
    await expect(access(join(home, ".config", "note", "config.json"))).rejects.toThrow();
  });

  it("asks only once: the next run uses the saved config", async () => {
    const home = await tempDir();
    const first = await terminal(["new", "One"], { home });
    await first.waitFor("Where should quill keep your notes?");
    await first.press(KEY.enter);
    await first.waitFor("How should quill store your notes?");
    await first.press(KEY.enter);
    await first.result;

    const second = await terminal(["list"], { home });
    const result = await second.result;

    expect(second.screen()).toBe("");
    expect(result.stdout).toContain("One");
  });

  it("quill with no arguments sets up first, then opens the notes browser", async () => {
    const home = await tempDir();
    const t = await terminal([], { home });
    await t.waitFor("Where should quill keep your notes?");
    await t.press(KEY.enter);
    await t.waitFor("How should quill store your notes?");
    await t.press(KEY.enter);
    await t.waitFor("No notes yet.");
    await t.press("q");
    const result = await t.result;

    expect(result.code).toBe(0);
    expect((await readConfig(home)).dir).toBe(join(home, "Notes"));
    expect(result.stdout).toContain("✓ Saved to");
  });
});
