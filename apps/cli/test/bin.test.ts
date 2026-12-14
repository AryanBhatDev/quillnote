import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { build } from "tsdown";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tempDir } from "./helpers.js";

const execFileAsync = promisify(execFile);
/** Runs the built bin with stdin closed (a pipe with nothing in it). */
function quillBin(args: string[], env: NodeJS.ProcessEnv) {
  const child = execFileAsync(process.execPath, [bin, ...args], { env });
  child.child.stdin?.end();
  return child;
}
let bin: string;
let outDir: string;

// Builds the real bundle once, so this checks what users run (`process` wiring included).
beforeAll(async () => {
  // Inside the package, so the bundle resolves its external dependencies (yargs) as the installed one does.
  const cache = join(import.meta.dirname, "..", "node_modules", ".cache");
  await mkdir(cache, { recursive: true });
  outDir = await mkdtemp(join(cache, "quill-bin-"));
  await build({ config: join(import.meta.dirname, "..", "tsdown.config.ts"), outDir, logLevel: "silent" });
  bin = join(outDir, "bin.mjs");
}, 60_000);

afterAll(() => rm(outDir, { recursive: true, force: true }));

describe("the quill binary", () => {
  it("exits quietly when the reader goes away (quill list | head -1)", async () => {
    const home = await tempDir();
    const child = spawn(process.execPath, [bin, "--help"], {
      env: { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: join(home, ".config") },
      stdio: ["ignore", "pipe", "pipe"],
    });
    // Close the read end before quill writes a thing, as head does once it has its lines.
    child.stdout.destroy();
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const code = await new Promise((resolve) => child.on("exit", resolve));
    expect(stderr).toBe("");
    expect(code).toBe(0);
  });

  it("prints no experimental warning when using SQLite", async () => {
    const home = await tempDir();
    const env = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: join(home, ".config") };
    await quillBin(["config", "--dir", join(home, "Notes"), "--format", "sqlite"], env);

    const saved = await quillBin(["new", "Hello"], env);
    const listed = await quillBin(["list"], env);

    expect(saved.stderr).toBe("");
    expect(listed.stderr).toBe("");
    expect(listed.stdout).toContain("Hello");
  });
});
