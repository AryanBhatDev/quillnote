import { readFile, stat } from "node:fs/promises";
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
});
