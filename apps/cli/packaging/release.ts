import { execFileSync, spawnSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { buildPackages, OUT } from "./build.js";
import { packageName, PLATFORMS } from "./platforms.js";

/**
 * Publishes `quillnote` and its platform packages.
 *
 *   pnpm --filter quillnote release              # builds, and shows what would be published
 *   pnpm --filter quillnote release --publish    # publishes; npm asks for the one-time password
 *
 * A version already on the registry is skipped, so a release that stopped
 * halfway (an expired password, say) continues when run again. It has to
 * continue from the same commit: `quillnote` and its programs belong together.
 */

/** Pre-releases go to `next`, so `npm install quillnote` keeps giving the last release. */
export const tagFor = (version: string): "latest" | "next" => (version.includes("-") ? "next" : "latest");

export interface ReleaseOptions {
  /** Folders to publish, in this order. */
  folders: readonly string[];
  /** Without it, npm only reports what it would do. */
  publish: boolean;
  registry?: string | undefined;
  env?: NodeJS.ProcessEnv;
  log?(line: string): void;
}

export async function release({ folders, publish, registry, env = process.env, log = console.log }: ReleaseOptions): Promise<void> {
  const at = registry ? ["--registry", registry] : [];
  for (const folder of folders) {
    const { name, version, gitHead } = JSON.parse(await readFile(join(folder, "package.json"), "utf8")) as { name: string; version: string; gitHead?: string };
    const tag = tagFor(version);
    const published = findPublished(name, version, at, env);
    if (published) {
      if (published.gitHead !== gitHead) {
        throw new Error(`${name}@${version} was already published from ${published.gitHead ?? "an unknown commit"}, and this is ${gitHead ?? "an unknown commit"}.\nContinue from that commit, or release a new version.`);
      }
      log(`${name}@${version} is already published; skipped`);
      continue;
    }
    log(`${publish ? "publishing" : "would publish"} ${name}@${version} under ${tag}`);
    // With the terminal passed on, npm can ask for the one-time password.
    execFileSync("npm", ["publish", folder, "--tag", tag, "--access", "public", ...at, ...(publish ? [] : ["--dry-run"])], { env, stdio: "inherit" });
  }
}

/** Asks the registry; undefined when the version isn't there. Anything but a clear answer stops the release. */
function findPublished(name: string, version: string, at: string[], env: NodeJS.ProcessEnv): { gitHead?: string } | undefined {
  const { status, stdout, stderr } = spawnSync("npm", ["view", `${name}@${version}`, "version", "gitHead", "--json", ...at], { env, encoding: "utf8" });
  // npm 11 prints nothing for a missing version of an existing package; a missing package is E404.
  if (status === 0) {
    if (!stdout.trim()) return undefined;
    // With only one of the two fields there, npm prints its bare value.
    const found = JSON.parse(stdout) as { gitHead?: string } | string;
    return typeof found === "string" ? {} : found;
  }
  if (`${stdout}${stderr}`.includes("E404")) return undefined;
  throw new Error(`Couldn't ask the registry about ${name}@${version}:\n${stderr}`);
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { publish: { type: "boolean", default: false }, "skip-build": { type: "boolean", default: false }, registry: { type: "string" } },
  });
  if (process.platform !== "darwin") throw new Error("Release from a Mac: the macOS programs have to be signed there.");
  if (values.publish) {
    if (values["skip-build"]) throw new Error("--skip-build is for trying a release: what was built earlier may not match this commit.");
    const changes = execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" });
    if (changes) throw new Error(`Commit or remove these changes first, so the release matches a commit:\n${changes}`);
  }
  // `quillnote` last: once it's there, everything it needs is too.
  const names = [...PLATFORMS.map(packageName), "quillnote"];
  const folders = names.map((name) => join(OUT, name));
  if (values["skip-build"]) await Promise.all(folders.map((folder) => access(folder)));
  else await buildPackages(PLATFORMS);
  await release({ folders, publish: values.publish, registry: values.registry });
  if (!values.publish) console.log("\nNothing was published. Add --publish to do it.");
}
