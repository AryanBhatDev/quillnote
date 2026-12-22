import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { loadavg } from "node:os";
import { join } from "node:path";
import { buildPackages, OUT } from "./build.js";
import { hostPlatform, packageName } from "./platforms.js";

/**
 * Measures the packages built for this machine, started through the launcher
 * as users start them: what the launcher adds, then the benchmark with 10,000
 * notes. Fails when a limit is certainly broken (see `certainlyOver` in
 * packages/bench). Arguments go to the benchmark: `--quick`, `--busy-ok`.
 */
const LAUNCHES = 40;
const results = join(import.meta.dirname, "../dist/speed");
const launcher = join(OUT, "quillnote/bin/quill");
const program = join(OUT, packageName(hostPlatform()), "bin/quill");

await buildPackages([hostPlatform()]);
await mkdir(results, { recursive: true });

// In turns, so that both meet the same load.
const times = { launcher: [] as number[], program: [] as number[] };
for (let i = 0; i <= LAUNCHES; i++) {
  for (const [name, path] of [["launcher", launcher], ["program", program]] as const) {
    const start = performance.now();
    const { status } = spawnSync(path, ["--version"], { stdio: "ignore" });
    if (status !== 0) throw new Error(`${path} --version failed`);
    // The first launch of a new file includes the system's own checks of it.
    if (i > 0) times[name].push(performance.now() - start);
  }
}
const summary = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  return { best: sorted[0]!, median: sorted[Math.floor(sorted.length / 2)]! };
};
const through = summary(times.launcher);
const direct = summary(times.program);
const row = (name: string, { best, median }: { best: number; median: number }) => `| ${name} | ${best.toFixed(1)} | ${median.toFixed(1)} |`;
const table = [
  `Launching \`quill --version\` ${LAUNCHES} times, load ${loadavg()[0]!.toFixed(1)}. The benchmark's startup time includes the launcher.`,
  "",
  "| ms | Best | Median |",
  "|---|---|---|",
  row("Through the launcher", through),
  row("The program alone", direct),
  row("Launcher", { best: through.best - direct.best, median: through.median - direct.median }),
  "",
].join("\n");
console.log(table);
await writeFile(join(results, "launch.md"), table);

const target = join(results, "target.json");
await writeFile(
  target,
  JSON.stringify({
    name: "quill (this build)",
    collection: "json",
    prepare: [process.execPath, join(import.meta.dirname, "prepare-speed.ts"), "{notes}"],
    command: [launcher],
    env: {},
    files: { ".config/note/config.json": '{"dir": "{notes}", "format": "sqlite"}' },
    installed: [join(OUT, "quillnote/bin"), join(OUT, packageName(hostPlatform()))],
    keys: {
      down: "j",
      up: "k",
      first: "g",
      last: "G",
      quit: "q",
      search: { open: "/", shows: "enter done", prompt: "/ ", close: "\x1b" },
      typing: { open: "n", shows: "Enter next", close: "\x03" },
    },
  }),
);
const bench = join(import.meta.dirname, "../node_modules/@quillnote/bench/src/bench-cli.ts");
const known = join(import.meta.dirname, "speed-known.json");
const { status } = spawnSync(process.execPath, [bench, "--target", target, "--count", "10000", "--out", results, "--check", known, ...process.argv.slice(2)], { stdio: "inherit" });
process.exit(status ?? 1);
