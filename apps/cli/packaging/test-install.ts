import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { buildPackages, OUT } from "./build.js";
import { hostPlatform, packageName, PLATFORMS, platform, type Platform } from "./platforms.js";
import { startRegistry } from "./registry.js";
import { release } from "./release.js";

/**
 * Releases to a private registry, installs from it with npm, pnpm and bun, and
 * runs every program check on what was installed.
 *
 *   bun packaging/test-install.ts                        # on this machine
 *   bun packaging/test-install.ts --docker linux-arm64   # in a container; repeat for more
 *   bun packaging/test-install.ts --docker all
 */
const IMAGES = { glibc: "node:24-slim", musl: "node:24-alpine" } as const;
const PNPM = "pnpm@12";

const { values } = parseArgs({
  options: {
    docker: { type: "string", multiple: true },
    manager: { type: "string", multiple: true, default: ["npm", "pnpm", "bun"] },
    "skip-build": { type: "boolean", default: false },
  },
});
const targets = !values.docker ? [hostPlatform()] : values.docker.includes("all") ? PLATFORMS.filter((p) => p.os === "linux") : values.docker.map(platform);

let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures++;
};

const work = await mkdtemp(join(tmpdir(), "quill-install-"));
const registry = await startRegistry(work);
try {
  if (!values["skip-build"]) await buildPackages(targets);

  console.log("release to a private registry");
  // The current release, which has to stay `latest`.
  const old = join(work, "old");
  await mkdir(old);
  await writeFile(join(old, "package.json"), JSON.stringify({ name: "quillnote", version: "0.2.0" }));
  const quietly = { registry: registry.url, env: { ...registry.env, npm_config_loglevel: "error" }, log: () => {} };
  await release({ ...quietly, folders: [old], publish: true });
  const folders = [...targets.map(packageName), "quillnote"].map((name) => join(OUT, name));
  await release({ ...quietly, folders, publish: false });
  check(Object.keys(await tags("quillnote")).length === 1, "a dry run publishes nothing");
  await release({ ...quietly, folders, publish: true });
  const { version } = (await import(join(OUT, "quillnote/package.json"))) as { version: string };
  const published = await tags("quillnote");
  check(published.latest === "0.2.0" && published.next === version, `${version} is next, and latest is still 0.2.0`);
  const skipped: string[] = [];
  await release({ ...quietly, folders, publish: true, log: (line) => skipped.push(line) });
  check(skipped.length === folders.length && skipped.every((line) => line.endsWith("skipped")), "running it again publishes nothing twice");
  const other = join(work, "other");
  await cp(join(OUT, "quillnote"), other, { recursive: true });
  const manifest = JSON.parse(await readFile(join(other, "package.json"), "utf8")) as object;
  await writeFile(join(other, "package.json"), JSON.stringify({ ...manifest, gitHead: "0".repeat(40) }));
  const refused = await release({ ...quietly, folders: [other], publish: true }).then(() => "", (error: Error) => error.message);
  check(refused.includes("already published from"), "a release doesn't continue from another commit");

  for (const target of targets) {
    const checker = join(work, `check-${target.id}`);
    await Bun.build({ entrypoints: [join(import.meta.dirname, "../test/program/check-cli.ts")], compile: { target: `bun-${target.id}`, outfile: checker } as Bun.CompileBuildOptions });
    if (values.docker) inContainers(target, checker);
    else for (const manager of values.manager) onThisMachine(target, checker, manager);
  }
} finally {
  registry.stop();
  await rm(work, { recursive: true, force: true });
}
if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log("all checks passed");

async function tags(name: string): Promise<Record<string, string>> {
  return ((await (await fetch(`${registry.url}${name}`)).json()) as { "dist-tags": Record<string, string> })["dist-tags"];
}

function onThisMachine(target: Platform, checker: string, manager: string): void {
  console.log(`${target.id}, ${manager}`);
  const { status } = spawnSync(join(import.meta.dirname, "install-and-check.sh"), [manager, registry.url, checker, packageName(target)], {
    // The pinned Bun and pnpm come from this repository's own PATH.
    env: { PATH: process.env.PATH, HOME: registry.env.HOME, TMPDIR: process.env.TMPDIR, LANG: process.env.LANG },
    stdio: "inherit",
  });
  check(status === 0, `${manager} on ${target.id}`);
}

function inContainers(target: Platform, checker: string): void {
  const url = `http://host.docker.internal:${registry.port}/`;
  const docker = (image: string, mounts: string[], script: string) =>
    spawnSync(
      "docker",
      ["run", "--rm", "--init", "--platform", `linux/${target.cpu === "x64" ? "amd64" : "arm64"}`, "--add-host", "host.docker.internal:host-gateway", ...mounts.flatMap((m) => ["-v", m]), image, "sh", "-c", script],
      { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" },
    );
  const tools = [`${checker}:/check:ro`, `${join(import.meta.dirname, "install-and-check.sh")}:/install-and-check.sh:ro`];
  for (const manager of values.manager) {
    console.log(`${target.id} in ${IMAGES[target.libc!]}, ${manager}`);
    const get = { npm: ":", pnpm: `npm install -g --silent ${PNPM}`, bun: `npm install -g --silent bun@${Bun.version}` }[manager] ?? ":";
    const { status, stdout } = docker(IMAGES[target.libc!], tools, `${get} && /install-and-check.sh ${manager} ${url} /check ${packageName(target)}`);
    process.stdout.write(stdout);
    check(status === 0, `${manager} on ${target.id}`);
  }
  if (target.libc !== "musl") return;

  console.log(`${target.id} in a bare Alpine`);
  const quill = "/lib/node_modules/quillnote/bin/quill";
  const bare = docker("alpine:3.22", [`${OUT}:/lib/node_modules:ro`, tools[0]!], `${quill} --version 2>&1; echo "exit $?"; apk add -q libstdc++ && /check ${quill}`);
  process.stdout.write(bare.stdout);
  check(bare.stdout.includes("run apk add libstdc++") && bare.stdout.includes("exit 1"), "says which libraries are missing");
  check(bare.status === 0, "works once they are installed");
}
