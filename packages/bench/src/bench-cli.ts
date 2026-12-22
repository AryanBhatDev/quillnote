import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cpus, release, totalmem } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SIZES } from "./collection.ts";
import { load, maxLoad } from "./load.ts";
import { floor, measure } from "./measure.ts";
import { certainlyOver, markdown, type Report } from "./report.ts";
import { size } from "./size.ts";
import { readTarget } from "./target.ts";

const USAGE = `Measures a Quillnote program in a real terminal.

  bun run bench --target targets/quill-0.2-sqlite.json [--target another.json]

  --target <file>  a program to measure; repeat for more
  --count <n>      notes in the collection; repeat for more (default ${SIZES.join(", ")})
  --out <folder>   where to write results.json and report.md (default results)
  --label <text>   a note for the report, e.g. "x64 under emulation: not evidence of speed"
  --check <file>   fail when even the best time, or the memory, is over a limit; the file lists known failures with their tickets
  --quick          few repeats: checks that everything runs, not how fast it is
  --busy-ok        start even when the machine is busy; the report is then marked provisional
  --max-load <n>   the highest 1-minute load to start under (default ${maxLoad()} on this machine)

The largest collection gets the most repeats, because the limits apply to it. The others get a third.`;

const { values } = parseArgs({
  options: {
    target: { type: "string", multiple: true },
    count: { type: "string", multiple: true },
    out: { type: "string", default: "results" },
    label: { type: "string" },
    "busy-ok": { type: "boolean", default: false },
    "max-load": { type: "string" },
    check: { type: "string" },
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

const limit = values["max-load"] === undefined ? maxLoad() : Number(values["max-load"]);
const overridden = load() > limit;
if (overridden && !values.quick && !values["busy-ok"]) {
  console.error(`The machine is too busy to time anything: load ${load().toFixed(1)}, and it should be ${limit} or less.\nWait, or pass --busy-ok to get results marked provisional.`);
  process.exit(3);
}

const counts = values.count?.map(Number) ?? [...SIZES];
const QUICK = { launches: 3, moves: 10, opens: 3, typed: 30 };
const FULL = { launches: 20, moves: 100, opens: 15, typed: 150 };
const THIRD = { launches: 7, moves: 34, opens: 5, typed: 50 };
const repeatsFor = (count: number) => (values.quick ? QUICK : count === Math.max(...counts) ? FULL : THIRD);
const report: Report = {
  ...(values.label ? { label: values.label } : {}),
  date: new Date().toISOString(),
  machine: { cpu: cpus()[0]?.model ?? "unknown", cores: cpus().length, memory: totalmem(), system: `${process.platform} ${release()} ${process.arch}`, bun: Bun.version },
  maxLoad: limit,
  overridden,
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
      const result = await measure(target, { ...repeatsFor(count), count, work: values.out });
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
if (values.check) {
  const result = certainlyOver(report, JSON.parse(await readFile(values.check, "utf8")) as Record<string, string>);
  for (const line of result.known) console.log(`known   ${line}`);
  for (const name of result.fixed) console.log(`better  ${name}: now within its limit; if that holds, remove it from ${values.check}`);
  for (const line of result.failures) console.error(`OVER    ${line}`);
  failures.push(...result.failures);
}
process.exit(failures.length ? 1 : 0);
