import { readFile } from "node:fs/promises";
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
