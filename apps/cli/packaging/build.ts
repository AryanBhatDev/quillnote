import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { chmod, copyFile, mkdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { LICENSES, licenses } from "./licenses.js";
import { hostPlatform, packageName, type Platform, PLATFORMS, platform } from "./platforms.js";

const cli = join(import.meta.dirname, "..");
/** Where the npm packages are put together, one folder each. */
export const OUT = join(cli, "dist/npm");

/**
 * How the program is compiled. `bytecode` is the release default. The other
 * two make a smaller program, but Bun 1.5 calls both experimental, and `aot`
 * only builds for the platform it runs on.
 */
export const MODES = {
  bytecode: { build: { minify: true, bytecode: true }, compile: {} },
  trim: { build: { minify: true, bytecode: true }, compile: { trim: true } },
  aot: { build: { minify: true }, compile: { aot: true } },
} as const;
export type Mode = keyof typeof MODES;

/** Compiles the program for `target` into `outfile`. Returns the licences of what is in it. */
export async function compile(target: Platform, outfile: string, mode: Mode = "bytecode"): Promise<string> {
  if (mode === "aot" && target.id !== hostPlatform().id) throw new Error(`An aot build for ${target.id} has to run on ${target.id}.`);
  const { build, compile } = MODES[mode];
  const native = await nativeLibrary(target);
  const { metafile } = await Bun.build({
    // A worker is a program of its own, which the main one finds by its path.
    entrypoints: [join(cli, "src/bin.ts"), join(cli, "src/store/search-worker.ts"), join(cli, "src/store/save-worker.ts")],
    root: join(cli, "src"),
    ...build,
    format: "esm",
    metafile: true,
    compile: {
      target: `bun-${target.id}`,
      outfile,
      // quill often runs in someone's project folder; that project's settings aren't for it.
      autoloadDotenv: false,
      autoloadBunfig: false,
      ...compile,
    } as Bun.CompileBuildOptions,
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.QUILL_SEARCH_WORKER": '"/$bunfs/root/store/search-worker.js"',
      "process.env.QUILL_SAVE_WORKER": '"/$bunfs/root/store/save-worker.js"',
      ...(target.os === "linux" ? { "process.env.OPENTUI_LIBC": JSON.stringify(target.libc) } : {}),
    },
    plugins: [
      withoutDevtools,
      {
        name: "OpenTUI's native library for the target",
        // Every platform's name leads to the one library, because OpenTUI names them all in its code.
        setup: (build) => void build.onResolve({ filter: /^@opentui\/core-(darwin|linux|win32)-/ }, () => ({ path: native })),
      },
    ],
  });
  await chmod(outfile, 0o755);
  if (target.os === "darwin") sign(outfile);
  if (!metafile) throw new Error("Bun didn't say which files are in the program.");
  return licenses(Object.keys(metafile.inputs));
}

/** OpenTUI's native library for `target`. pnpm installs only this machine's, so the others are fetched once into dist. */
async function nativeLibrary(target: Platform): Promise<string> {
  const require = createRequire(import.meta.resolve("@opentui/core"));
  const version = (JSON.parse(await readFile(join(cli, "package.json"), "utf8")) as { devDependencies: Record<string, string> }).devDependencies["@opentui/core"]!;
  const name = `@opentui/core-${target.id}`;
  try {
    return require.resolve(name);
  } catch {
    const prefix = join(cli, "dist/native", version, target.id);
    const path = join(prefix, "node_modules", name, "index.bun.js");
    if (!existsSync(path)) {
      await mkdir(prefix, { recursive: true });
      execFileSync("npm", ["install", "--prefix", prefix, "--force", "--no-audit", "--no-fund", `${name}@${version}`], { stdio: "pipe" });
    }
    return path;
  }
}

/**
 * Bun's own signature is still on an Intel Mac program, and no longer matches
 * it, which macOS can refuse to run. Signing needs a Mac, so a build made
 * elsewhere is only good for tests; release.ts checks.
 */
function sign(program: string): void {
  if (process.platform !== "darwin") return;
  execFileSync("codesign", ["--force", "--sign", "-", program], { stdio: "pipe" });
  execFileSync("codesign", ["--verify", "--strict", program], { stdio: "pipe" });
}

/**
 * Ink and OpenTUI turn on React's debugging when DEV=true, which people set for
 * other reasons. In a compiled program that prints an error or looks for a
 * debugger, so take the check out.
 */
const withoutDevtools: Bun.BunPlugin = {
  name: "without devtools",
  setup(build) {
    let opentui = false;
    build.onLoad({ filter: /\/(ink\/build\/(reconciler|ink)|@opentui\/react\/[^/]+)\.js$/ }, async ({ path }) => {
      const source = await readFile(path, "utf8");
      const contents = source.replaceAll(/process\.env\[(['"])DEV\1\] === (['"])true\2/g, "false");
      // OpenTUI's file with the check has a new name in each version, so look for it in all of them.
      if (path.includes("/@opentui/")) opentui ||= contents !== source;
      else if (contents === source) throw new Error(`${path} no longer checks DEV the way this build expects.`);
      return { contents, loader: "js" };
    });
    build.onEnd(() => {
      if (!opentui) throw new Error("@opentui/react no longer checks DEV the way this build expects.");
    });
  },
};

/** Puts together the npm packages: `quillnote`, and one per platform. Returns their folders, `quillnote` last. */
export async function buildPackages(platforms: readonly Platform[], mode: Mode = "bytecode", out = OUT): Promise<string[]> {
  const source = JSON.parse(await readFile(join(cli, "package.json"), "utf8")) as Record<string, unknown> & { version: string };
  const { version, description, homepage, bugs, repository, license, author, keywords } = source;
  // The commit, so that release.ts can tell when a half-finished release continues from another one.
  const gitHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: cli, encoding: "utf8" }).trim();
  const shared = { version, homepage, bugs, repository, license, author, gitHead };
  const write = async (name: string, manifest: object) => {
    const folder = join(out, name);
    await rm(folder, { recursive: true, force: true });
    await mkdir(join(folder, "bin"), { recursive: true });
    await writeFile(join(folder, "package.json"), `${JSON.stringify({ name, ...manifest }, null, 2)}\n`);
    await copyFile(join(cli, "LICENSE"), join(folder, "LICENSE"));
    return folder;
  };

  const folders: string[] = [];
  for (const target of platforms) {
    const name = packageName(target);
    const folder = await write(name, {
      ...shared,
      description: `The Quillnote program for ${target.id}. Install quillnote instead; it brings this one.`,
      os: [target.os],
      cpu: [target.cpu],
      ...(target.libc ? { libc: [target.libc] } : {}),
      files: ["bin/quill", LICENSES],
      // Yarn otherwise keeps packages zipped, and a program can't start from there.
      preferUnplugged: true,
    });
    await writeFile(join(folder, "README.md"), `# ${name}\n\nThe [Quillnote](https://www.npmjs.com/package/quillnote) program for ${target.id}. Install \`quillnote\` instead; it brings this package where it's needed.\n`);
    await writeFile(join(folder, LICENSES), await compile(target, join(folder, "bin/quill"), mode));
    folders.push(folder);
  }

  const main = await write("quillnote", {
    ...shared,
    description,
    keywords,
    bin: { quill: "bin/quill", note: "bin/quill" },
    files: ["bin/quill"],
    // On Windows, npm refuses the install and prints this list, which is the one place it can mention WSL.
    os: ["darwin", "linux", WINDOWS_HINT],
    // Always every platform and the exact version, whichever ones were built here.
    optionalDependencies: Object.fromEntries(PLATFORMS.map((p) => [packageName(p), version])),
  });
  await copyFile(join(cli, "README.md"), join(main, "README.md"));
  await copyFile(join(cli, "bin/quill"), join(main, "bin/quill"));
  await chmod(join(main, "bin/quill"), 0o755);
  // So that bin/quill finds the programs here as it does once installed, and can be run in place.
  await rm(join(out, "node_modules"), { force: true });
  await symlink(".", join(out, "node_modules"));
  return [...folders, main];
}

const WINDOWS_HINT = "on Windows install it inside WSL";

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      platform: { type: "string", multiple: true },
      all: { type: "boolean", default: false },
      mode: { type: "string", default: "bytecode" },
    },
  });
  if (!(values.mode in MODES)) throw new Error(`Unknown mode "${values.mode}". Use one of: ${Object.keys(MODES).join(", ")}.`);
  const platforms = values.all ? PLATFORMS : values.platform ? values.platform.map(platform) : [hostPlatform()];
  for (const folder of await buildPackages(platforms, values.mode as Mode)) {
    console.log(`${folder} (${((await stat(join(folder, "bin/quill"))).size / 1e6).toFixed(1)} MB)`);
  }
}
