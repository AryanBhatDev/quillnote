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
