import { execFile } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tempDir } from "./helpers.js";

const refuse = join(import.meta.dirname, "fixtures/refuse-interfaces.ts");
const src = join(import.meta.dirname, "../src");

/** Runs a file of quill's in a process that ends with code 99 if it loads Ink, OpenTUI or React. */
async function start(file: string, args: string[], home: string) {
  const env = { HOME: home, XDG_CONFIG_HOME: join(home, ".config"), NOTE_DIR: join(home, "notes"), PATH: process.env.PATH };
  return new Promise<{ code: unknown; stderr: string }>((resolve) => {
    const child = execFile(process.execPath, ["--preload", refuse, join(src, file), ...args], { env, cwd: home }, (error, _, stderr) => resolve({ code: error?.code ?? 0, stderr }));
    child.stdin!.end();
  });
}

describe("commands start without loading Ink or OpenTUI, which take longer than the command", () => {
  it.each([[["new", "Buy milk"]], [["list"]], [["--help"]], [["migrate", "--to", "sqlite"]], [[]]])("quill %j", async (args) => {
    const home = await tempDir();
    await mkdir(join(home, "notes"));
    expect(await start("bin.ts", args, home)).toEqual({ code: 0, stderr: "" });
  });

  it("quill migrate, with 0.2 notes to move", async () => {
    const home = await tempDir();
    await mkdir(join(home, "notes"));
    await copyFile(join(import.meta.dirname, "fixtures/v0.2/notes.json"), join(home, "notes/notes.json"));
    expect(await start("bin.ts", ["migrate", "--to", "sqlite"], home)).toEqual({ code: 0, stderr: "" });
  });

  it("and this check notices when something does", async () => {
    expect(await start("prompts/index.tsx", [], await tempDir())).toMatchObject({ code: 99 });
  });
});
