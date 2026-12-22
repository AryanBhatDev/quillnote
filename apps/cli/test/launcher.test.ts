import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { packageName, PLATFORMS } from "../packaging/platforms.js";
import { tempDir } from "./helpers.js";

/**
 * bin/quill, laid out as each package manager installs it. The programs are
 * stand-ins that print their platform and arguments; `uname` is replaced
 * because the test can't change the machine. Real programs, and telling glibc
 * from musl, are covered by packaging/test-install.ts and test-docker.ts.
 */
const layouts = {
  "npm (nested, linked from bin)": { main: "lib/node_modules/quillnote", programs: "lib/node_modules/quillnote/node_modules" },
  "bun (side by side, linked from bin)": { main: "global/node_modules/quillnote", programs: "global/node_modules" },
  "pnpm (in the store, linked twice)": { main: ".pnpm/quillnote@1.0.0/node_modules/quillnote", programs: ".pnpm/quillnote@1.0.0/node_modules" },
};

async function script(path: string, text: string) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `#!/bin/sh\n${text}\n`);
  await chmod(path, 0o755);
}

async function install(platforms: string[], layout: (typeof layouts)[keyof typeof layouts] = Object.values(layouts)[0]!) {
  // A space in the path, as in "/Users/Jo Smith".
  const root = join(await tempDir(), "a folder");
  await mkdir(join(root, layout.main, "bin"), { recursive: true });
  await copyFile(join(import.meta.dirname, "../bin/quill"), join(root, layout.main, "bin/quill"));
  for (const id of platforms) {
    await script(join(root, layout.programs, `quillnote-${id}`, "bin/quill"), `echo "${id}"; for a in "$@"; do echo "<$a>"; done; exit 7`);
  }
  await mkdir(join(root, "bin"));
  await symlink(join(root, layout.main, "bin/quill"), join(root, "bin/linked"));
  await symlink("linked", join(root, "bin/quill"));
  return root;
}

async function launch(root: string, uname: string, args: string[] = []) {
  await script(join(root, "fake/uname"), `echo "${uname}"`);
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(join(root, "bin/quill"), args, { env: { PATH: `${join(root, "fake")}:/usr/bin:/bin` } }, (error, stdout, stderr) =>
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr }),
    );
  });
}

describe("the quill launcher", () => {
  it.each(Object.entries(layouts))("runs the program installed by %s", async (_, layout) => {
    const result = await launch(await install(["darwin-arm64"], layout), "Darwin arm64", ["new", "Buy  milk", "", "$HOME"]);

    // The program's own arguments, output and exit code, untouched.
    expect(result).toEqual({ code: 7, stdout: "darwin-arm64\n<new>\n<Buy  milk>\n<>\n<$HOME>\n", stderr: "" });
  });

  it("runs the program installed by pnpm 11 and later (through a linked folder)", async () => {
    const root = await install(["linux-arm64"], { main: "store/links/quillnote/1.0.0/node_modules/quillnote", programs: "store/links/quillnote/1.0.0/node_modules" });
    await mkdir(join(root, "global/node_modules"), { recursive: true });
    await symlink(join(root, "store/links/quillnote/1.0.0/node_modules/quillnote"), join(root, "global/node_modules/quillnote"));
    await rm(join(root, "bin/quill"));
    await script(join(root, "bin/quill"), `exec "${root}/global/node_modules/quillnote/bin/quill" "$@"`);

    expect((await launch(root, "Linux aarch64", ["list"])).stdout).toBe("linux-arm64\n<list>\n");
  });

  it("works when started by a relative path", async () => {
    const root = await install(["darwin-arm64"]);
    await script(join(root, "fake/uname"), `echo "Darwin arm64"`);
    const cwd = join(root, "lib/node_modules/quillnote/bin");
    const stdout = await new Promise((resolve) =>
      execFile("./quill", { cwd, env: { PATH: `${join(root, "fake")}:/usr/bin:/bin` }, timeout: 10_000 }, (_, out) => resolve(out)),
    );
    expect(stdout).toBe("darwin-arm64\n");
  });

  it("runs the program there is on a Mac, when Node and the terminal disagree about Rosetta", async () => {
    expect((await launch(await install(["darwin-x64"]), "Darwin arm64")).stdout).toBe("darwin-x64\n");
    expect((await launch(await install(["darwin-arm64"]), "Darwin x86_64")).stdout).toBe("darwin-arm64\n");
  });

  it.each(["MINGW64_NT-10.0-22631 x86_64", "MSYS_NT-10.0 x86_64", "CYGWIN_NT-10.0 x86_64"])("points %s to WSL", async (uname) => {
    const result = await launch(await install([]), uname);

    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr:
        "  ✗ Quillnote runs on Windows through WSL, not directly.\n" +
        "    Set up WSL (https://learn.microsoft.com/windows/wsl/install), then run npm install -g quillnote inside it.\n",
    });
  });

  it.each(["FreeBSD amd64", "Linux armv7l", "Linux riscv64"])("says that %s isn't supported, and what is", async (uname) => {
    const result = await launch(await install([]), uname);

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ Quillnote doesn't run on this system (${uname}).\n` +
        "    It needs macOS or Linux on a 64-bit ARM or Intel/AMD processor. On Windows, use WSL.\n",
    );
  });

  it("explains a missing program and how to get it", async () => {
    const result = await launch(await install(["linux-x64"]), "Darwin arm64");

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "  ✗ The part of Quillnote for this system (quillnote-darwin-arm64) isn't installed.\n" +
        "    Install it again with npm install -g quillnote, without --omit=optional or --no-optional.\n",
    );
  });

  it("looks for the packages that are published", () => {
    expect(PLATFORMS.map(packageName)).toEqual([
      "quillnote-darwin-arm64",
      "quillnote-darwin-x64",
      "quillnote-linux-arm64",
      "quillnote-linux-x64",
      "quillnote-linux-arm64-musl",
      "quillnote-linux-x64-musl",
    ]);
  });
});
