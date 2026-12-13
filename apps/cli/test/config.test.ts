import { existsSync } from "node:fs";
import { chmod, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { quill, tempDir } from "./helpers.js";

describe("quill config --dir", () => {
  it("remembers the notes folder for later runs", async () => {
    const home = await tempDir();
    const notes = join(home, "Notes");

    const set = await quill(["config", "--dir", notes], { home });
    const saved = await quill(["new", "Buy milk"], { home });
    const listed = await quill(["list"], { home });

    expect(set.code).toBe(0);
    expect(set.stdout).toBe(`  ✓ Notes folder set to ${notes}\n`);
    expect(saved.code).toBe(0);
    expect(listed.stdout).toContain("Buy milk");
    const file = JSON.parse(await readFile(join(notes, "notes.json"), "utf8"));
    expect(file.notes[0].title).toBe("Buy milk");
  });

  it("writes the config under $XDG_CONFIG_HOME/note", async () => {
    const home = await tempDir();
    const xdg = join(home, "xdg");

    await quill(["config", "--dir", join(home, "Notes")], { home, env: { XDG_CONFIG_HOME: xdg } });

    const config = JSON.parse(await readFile(join(xdg, "note", "config.json"), "utf8"));
    expect(config).toEqual({ dir: join(home, "Notes"), format: "json" });
  });

  it("falls back to ~/.config/note when XDG_CONFIG_HOME isn't set", async () => {
    const home = await tempDir();

    await quill(["config", "--dir", join(home, "Notes")], { home, env: { XDG_CONFIG_HOME: undefined } });

    const config = JSON.parse(await readFile(join(home, ".config", "note", "config.json"), "utf8"));
    expect(config.dir).toBe(join(home, "Notes"));
  });
});

describe("NOTE_DIR", () => {
  it("overrides the configured folder for one run only", async () => {
    const home = await tempDir();
    const configured = join(home, "Notes");
    const project = join(home, "project-notes");
    await quill(["config", "--dir", configured], { home });

    await quill(["new", "Project note"], { home, env: { NOTE_DIR: project } });
    await quill(["new", "Home note"], { home });

    const titles = async (dir: string) =>
      JSON.parse(await readFile(join(dir, "notes.json"), "utf8")).notes.map((n: { title: string }) => n.title);
    expect(await titles(project)).toEqual(["Project note"]);
    expect(await titles(configured)).toEqual(["Home note"]);
    const config = JSON.parse(await readFile(join(home, ".config", "note", "config.json"), "utf8"));
    expect(config.dir).toBe(configured);
  });
});

describe("paths given to quill config --dir", () => {
  it("resolves a relative path against the folder quill runs in", async () => {
    const home = await tempDir();
    const cwd = join(home, "work");

    const result = await quill(["config", "--dir", "notes"], { home, cwd });

    expect(result.stdout).toBe(`  ✓ Notes folder set to ${join(cwd, "notes")}\n`);
  });

  it("expands a leading ~ to HOME", async () => {
    const home = await tempDir();

    const result = await quill(["config", "--dir", "~/Notes"], { home });

    expect(result.stdout).toBe(`  ✓ Notes folder set to ${join(home, "Notes")}\n`);
  });
});

describe("no config and no NOTE_DIR", () => {
  it("fails straight away even when stdin stays open", async () => {
    const { run } = await import("../src/run.js");
    const { PassThrough } = await import("node:stream");
    const home = await tempDir();
    const stderr = new PassThrough();
    let text = "";
    stderr.on("data", (chunk: Buffer) => (text += chunk.toString()));

    const code = await run({
      argv: ["list"],
      env: { HOME: home, XDG_CONFIG_HOME: join(home, ".config") },
      stdin: new PassThrough(), // never ends: a prompt here would hang the test
      stdout: new PassThrough(),
      stderr,
      isTTY: false,
      cwd: home,
    });

    expect(code).toBe(1);
    expect(text.split("\n").filter(Boolean)).toHaveLength(2);
    expect(text).toContain("NOTE_DIR");
    expect(text).toContain("quill config --dir");
  });
});

describe("a config file quill can't use", () => {
  async function withConfig(text: string) {
    const home = await tempDir();
    const path = join(home, ".config", "note", "config.json");
    await mkdir(join(home, ".config", "note"), { recursive: true });
    await writeFile(path, text);
    return { home, path, result: await quill(["list"], { home }) };
  }

  it("names the file when it isn't valid JSON", async () => {
    const { path, result } = await withConfig("{ dir: ");

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ ${path} isn't valid JSON.\n    Fix it by hand, or delete it and run quill config --dir <folder>.\n`,
    );
  });

  it("names the file when the folder is missing", async () => {
    const { path, result } = await withConfig(JSON.stringify({ format: "json" }));

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ ${path} has no notes folder ("dir").\n    Fix it by hand, or delete it and run quill config --dir <folder>.\n`,
    );
  });

  it("names the file when the format is unknown", async () => {
    const { path, result } = await withConfig(JSON.stringify({ dir: "/tmp/notes", format: "xml" }));

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ ${path} has an unknown format "xml".\n    Set "format" to "json" or "sqlite", or run quill config --format json.\n`,
    );
  });

  it("names the file when the folder is a relative path", async () => {
    const { path, result } = await withConfig(JSON.stringify({ dir: "notes", format: "json" }));

    expect(result.code).toBe(1);
    expect(result.stderr.split("\n").filter(Boolean)).toHaveLength(2);
    expect(result.stderr).toContain(path);
  });

  it("accepts a hand-edited ~ path and a missing format", async () => {
    const { home, result } = await withConfig(JSON.stringify({ dir: "~/Notes" }));

    expect(result.code).toBe(0);
    const saved = await quill(["new", "Hello"], { home });
    expect(saved.code).toBe(0);
    expect(JSON.parse(await readFile(join(home, "Notes", "notes.json"), "utf8")).notes).toHaveLength(1);
  });

  it("still reports a broken config when NOTE_DIR is set", async () => {
    const home = await tempDir();
    await mkdir(join(home, ".config", "note"), { recursive: true });
    await writeFile(join(home, ".config", "note", "config.json"), "nope");

    const result = await quill(["list"], { home, env: { NOTE_DIR: join(home, "n") } });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("isn't valid JSON");
  });
});

describe("quill config (show)", () => {
  it("prints the folder, format and config path, label first", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Notes"], { home });

    const result = await quill(["config"], { home });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      [
        `  Folder  ${join(home, "Notes")}`,
        "  Format  json",
        `  Config  ${join(home, ".config", "note", "config.json")}`,
        "",
      ].join("\n"),
    );
  });

  it("says when NOTE_DIR is overriding the folder", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Notes"], { home });

    const result = await quill(["config"], { home, env: { NOTE_DIR: "/tmp/project" } });

    expect(result.stdout).toContain("  Folder  /tmp/project (from NOTE_DIR)\n");
  });

  it("teaches the next step when nothing is set up yet", async () => {
    const home = await tempDir();

    const result = await quill(["config"], { home });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      [
        "  Folder  not set",
        "  Format  json",
        `  Config  ${join(home, ".config", "note", "config.json")} (not created yet)`,
        "",
        "  Pick a folder with quill config --dir ~/Notes.",
        "",
      ].join("\n"),
    );
  });

  it("dims the labels on a terminal and stays plain with NO_COLOR", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Notes"], { home });

    const colored = await quill(["config"], { home, isTTY: true });
    const plain = await quill(["config"], { home, isTTY: true, env: { NO_COLOR: "1" } });

    expect(colored.stdout).toMatch(/\u001b\[2mFolder/);
    expect(plain.stdout).not.toMatch(/\u001b\[/);
  });

  it("prints JSON with --json", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Notes"], { home });

    const result = await quill(["config", "--json"], { home });

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      dir: join(home, "Notes"),
      format: "json",
      source: "config",
      configPath: join(home, ".config", "note", "config.json"),
    });
  });

  it("prints null for the folder in JSON when nothing is set up", async () => {
    const home = await tempDir();

    const result = await quill(["config", "--json"], { home });

    expect(JSON.parse(result.stdout)).toMatchObject({ dir: null, format: "json", source: null });
  });
});

describe("the notes folder", () => {
  it("is created by quill config --dir if it doesn't exist", async () => {
    const home = await tempDir();
    const dir = join(home, "deep", "Notes");

    await quill(["config", "--dir", dir], { home });

    expect((await stat(dir)).isDirectory()).toBe(true);
  });

  it("can't be a folder quill can't write to", async () => {
    const home = await tempDir();
    const locked = join(home, "locked");
    await mkdir(locked);
    await chmod(locked, 0o500);

    const result = await quill(["config", "--dir", locked], { home });
    await chmod(locked, 0o700);

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ Can't write to ${locked}.\n    Pick a folder you can write to, or fix its permissions.\n`,
    );
    await expect(readFile(join(home, ".config", "note", "config.json"))).rejects.toThrow();
  });

  it("can't be created inside a folder quill can't write to", async () => {
    const home = await tempDir();
    const locked = join(home, "locked");
    await mkdir(locked);
    await chmod(locked, 0o500);

    const result = await quill(["config", "--dir", join(locked, "Notes")], { home });
    await chmod(locked, 0o700);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`✗ Can't write to ${join(locked, "Notes")}.`);
  });

  it("can't be a file", async () => {
    const home = await tempDir();
    const file = join(home, "notes.txt");
    await writeFile(file, "");

    const result = await quill(["config", "--dir", file], { home });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(`  ✗ ${file} is a file, not a folder.\n    Pick a folder for your notes instead.\n`);
  });

  it("gives a clear error when a configured folder becomes unwritable", async () => {
    const home = await tempDir();
    const dir = join(home, "Notes");
    await quill(["config", "--dir", dir], { home });
    await chmod(dir, 0o500);

    const result = await quill(["new", "Hello"], { home });
    await chmod(dir, 0o700);

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ Can't write to ${dir}.\n    Pick a folder you can write to with quill config --dir <folder>, or fix its permissions.\n`,
    );
  });
});

describe("quill config --format", () => {
  const readConfigFile = async (home: string) =>
    JSON.parse(await readFile(join(home, ".config", "note", "config.json"), "utf8"));

  it("switches the format while the folder has no notes yet", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Notes"], { home });

    const result = await quill(["config", "--format", "sqlite"], { home });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe("  ✓ Format set to sqlite\n");
    expect(await readConfigFile(home)).toEqual({ dir: join(home, "Notes"), format: "sqlite" });
  });

  it("points at quill migrate once the folder has notes", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Notes"], { home });
    await quill(["new", "Keep me"], { home });

    const result = await quill(["config", "--format", "sqlite"], { home });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ ${join(home, "Notes")} already has notes in json.\n` +
        "    Run quill migrate --to sqlite to convert them.\n",
    );
    expect((await readConfigFile(home)).format).toBe("json");
  });

  it("does nothing when the format is already set", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Notes"], { home });
    await quill(["new", "Keep me"], { home });

    const result = await quill(["config", "--format", "json"], { home });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe("  ✓ Format is already json\n");
  });

  it("sets folder and format together", async () => {
    const home = await tempDir();

    const result = await quill(["config", "--dir", "~/Notes", "--format", "sqlite"], { home });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(`  ✓ Notes folder set to ${join(home, "Notes")}\n  ✓ Format set to sqlite\n`);
    expect(await readConfigFile(home)).toEqual({ dir: join(home, "Notes"), format: "sqlite" });
  });

  it("checks the new folder, not the old one, when both change", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Old"], { home });
    await quill(["new", "Old note"], { home });

    const result = await quill(["config", "--dir", "~/New", "--format", "sqlite"], { home });

    expect(result.code).toBe(0);
    expect(await readConfigFile(home)).toEqual({ dir: join(home, "New"), format: "sqlite" });
  });

  it("needs a folder first", async () => {
    const home = await tempDir();

    const result = await quill(["config", "--format", "sqlite"], { home });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "  ✗ No notes folder is set up yet.\n" +
        "    Run quill config --dir ~/Notes --format sqlite to set both.\n",
    );
  });

  it("is a usage error for anything but json or sqlite", async () => {
    const home = await tempDir();

    const result = await quill(["config", "--format", "xml"], { home });

    expect(result.code).toBe(2);
    expect(result.stderr).toBe('  ✗ Unknown format "xml".\n    Use --format json or --format sqlite.\n');
  });
});

describe("a sqlite format", () => {
  it("keeps notes in notes.db in the folder", async () => {
    const home = await tempDir();
    await quill(["config", "--dir", "~/Notes", "--format", "sqlite"], { home });

    expect((await quill(["new", "Hello"], { home })).code).toBe(0);
    const result = await quill(["list"], { home });

    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain("Hello");
    expect(existsSync(join(home, "Notes", "notes.db"))).toBe(true);
    expect(existsSync(join(home, "Notes", "notes.json"))).toBe(false);
  });
});
