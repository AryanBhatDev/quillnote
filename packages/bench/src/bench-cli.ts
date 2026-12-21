import { mkdir, writeFile } from "node:fs/promises";
import { cpus, release, totalmem } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SIZES } from "./collection.ts";
import { floor, measure } from "./measure.ts";
import { markdown, type Report } from "./report.ts";
import { size } from "./size.ts";
import { readTarget } from "./target.ts";

const USAGE = `Measures a Quillnote program in a real terminal.

  bun run bench --target targets/quill-0.2-sqlite.json [--target another.json]

  --target <file>  a program to measure; repeat for more
  --count <n>      notes in the collection; repeat for more (default ${SIZES.join(", ")})
  --out <folder>   where to write results.json and report.md (default results)
  --label <text>   a note for the report, e.g. "x64 under emulation: not evidence of speed"
  --quick          few repeats: checks that everything runs, not how fast it is`;

const { values } = parseArgs({
  options: {
    target: { type: "string", multiple: true },
    count: { type: "string", multiple: true },
    out: { type: "string", default: "results" },
    label: { type: "string" },
    quick: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!values.target?.length) {
  console.error(`Name a program with --target.\n\n${USAGE}`);
  process.exit(2);
}

const counts = values.count?.map(Number) ?? [...SIZES];
const repeats = values.quick ? { launches: 3, moves: 10, opens: 3, typed: 30 } : { launches: 30, moves: 200, opens: 30, typed: 300 };
const report: Report = {
  ...(values.label ? { label: values.label } : {}),
  date: new Date().toISOString(),
  machine: { cpu: cpus()[0]?.model ?? "unknown", cores: cpus().length, memory: totalmem(), system: `${process.platform} ${release()} ${process.arch}`, bun: Bun.version },
  floor: await floor(values.quick ? 30 : 300),
  runs: [],
};
await mkdir(values.out, { recursive: true });
const failures: string[] = [];
for (const path of values.target) {
  const target = await readTarget(path);
  const installed = await size(target.installed);
  for (const count of counts) {
    try {
      const result = await measure(target, { ...repeats, count, work: values.out });
      report.runs.push({ ...result, size: installed });
      console.log(`${target.name}, ${count} notes: done (load ${result.load.before[0]!.toFixed(1)} to ${result.load.after[0]!.toFixed(1)})`);
    } catch (error) {
      failures.push(`${target.name}, ${count} notes: ${(error as Error).message}`);
      console.error(failures.at(-1));
    }
    // Saved after every run, so a failure later on loses nothing.
    await writeFile(join(values.out, "results.json"), `${JSON.stringify(report, null, 2)}\n`);
    await writeFile(join(values.out, "report.md"), markdown(report));
  }
}
console.log(`\n${markdown(report)}`);
process.exit(failures.length ? 1 : 0);
