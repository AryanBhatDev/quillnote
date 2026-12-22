import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fakeEditor } from "./edit-scenarios.js";
import { quill, seed, tempDir } from "./helpers.js";
import { note } from "./scenarios.js";
import { terminal } from "./terminal.js";

const fixture = (name: string) => join(import.meta.dirname, "fixtures", "v0.2", name);

/** Every file in the folder, by name, as hex. */
async function contents(dir: string): Promise<Record<string, string>> {
  const names = (await readdir(dir)).sort();
  return Object.fromEntries(await Promise.all(names.map(async (name) => [name, (await readFile(join(dir, name))).toString("hex")])));
}

/** A HOME set up by 0.2, with real 0.2 notes in `file`. */
async function from02(file: "notes.json" | "notes.db") {
  const home = await tempDir();
  const dir = join(home, "Notes");
  const config = join(home, ".config", "note", "config.json");
  await mkdir(dir);
  await mkdir(join(home, ".config", "note"), { recursive: true });
  await writeFile(config, JSON.stringify({ dir, format: file === "notes.json" ? "json" : "sqlite" }));
  await copyFile(fixture(file), join(dir, file));
  return { home, dir, config };
}

describe.each(["notes.json", "notes.db"] as const)("a folder with 0.2 notes in %s", (file) => {
  it("is refused by every command that uses notes, and nothing in it changes", async () => {
    const { home, dir, config } = await from02(file);
    const before = await contents(dir);
    const settings = await readFile(config, "utf8");
    const { id } = JSON.parse(await readFile(fixture("notes.json"), "utf8")).notes[0];

    for (const args of [
      ["list"], ["list", "--json"], ["list", "--tag", "home"], ["find", "a"], ["find", "a", "--json"], ["show", id], ["new", "Hello"],
      ["edit", id], ["rm", id, "--yes"], ["migrate", "--to", "sqlite"], ["migrate", "--to", "json"],
      ["config", "--format", "sqlite"], ["config", "--format", "json"], [],
    ]) {
      const result = await quill(args, { home, env: { EDITOR: fakeEditor("write") } });
      expect(result, args.join(" ")).toEqual({
        code: 1,
        stdout: "",
        stderr:
          `  ✗ ${join(dir, file)} has notes from Quillnote 0.2, which this version can't open yet.\n` +
          "    Nothing was changed. Keep using them with npm install -g quillnote@0.2.\n",
      });
    }

    expect(await contents(dir)).toEqual(before);
    expect(await readFile(config, "utf8")).toBe(settings);
  });

  it("is refused by the notes view before it opens", async () => {
    const { home, dir } = await from02(file);
    const before = await contents(dir);

    const t = await terminal([], { home });
    const result = await t.result;

    expect(t.screen()).toBe("");
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("has notes from Quillnote 0.2");
    expect(await contents(dir)).toEqual(before);
  });

  it("can still be picked with config --dir, which keeps the format 0.2 needs to find them", async () => {
    const { dir } = await from02(file);
    const home = await tempDir();

    expect((await quill(["config", "--dir", dir], { home })).code).toBe(0);

    const format = file === "notes.json" ? "json" : "sqlite";
    expect(JSON.parse(await readFile(join(home, ".config", "note", "config.json"), "utf8"))).toEqual({ dir, format });
    expect(JSON.parse((await quill(["config", "--json"], { home })).stdout).format).toBe(format);
  });
});

it("0.2 notes beside a new database aren't hidden by it", async () => {
  const dir = await tempDir();
  seed(dir, [note({ id: "aaaaa1", title: "New" })]);
  await copyFile(fixture("notes.json"), join(dir, "notes.json"));

  const result = await quill(["list"], { env: { NOTE_DIR: dir } });

  expect(result.code).toBe(1);
  expect(result.stderr).toContain(`${join(dir, "notes.json")} has notes from Quillnote 0.2`);
});
