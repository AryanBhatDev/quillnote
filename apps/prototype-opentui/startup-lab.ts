// PROTOTYPE, throwaway (#33). Where startup time goes: bun startup-lab.ts <notes.db> <runs> <program>...
import { existsSync, readFileSync, rmSync } from "node:fs";
import { loadavg } from "node:os";
import { Terminal } from "../../packages/bench/src/terminal.ts";

const [source, runs, ...programs] = process.argv.slice(2);
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)]!;
const db = "/tmp/quill-prototype-startup.db";
for (const suffix of ["", "-wal", "-shm"]) rmSync(db + suffix, { force: true });
Bun.spawnSync([programs[0]!, "import", source!, db]);
console.log(`load ${loadavg()[0]!.toFixed(1)}; medians of ${runs} launches, ms after the process was spawned`);
for (const program of programs) {
  const trace = "/tmp/quill-prototype-trace.json";
  const seen: number[] = [];
  const cpu: number[] = [];
  const instructions: number[] = [];
  const marks: Record<string, number[]> = {};
  const settings = { env: { PATH: process.env.PATH!, HOME: "/tmp", TERM: "xterm-256color", QUILL_DB: db, QUILL_BENCH_TRACE: trace, ...(process.env.EXTRA ? JSON.parse(process.env.EXTRA) : {}) }, cwd: "/tmp", columns: 120, rows: 40, timeout: 10_000 };
  for (let i = 0; i < Number(runs); i++) {
    const app = new Terminal([program], settings);
    seen.push((await app.until("the first note", (screen) => screen.some((row) => row.includes("Ref-00000")))) - app.started);
    const used = app.usage();
    cpu.push(used.cpu);
    instructions.push((used.instructions ?? 0) / 1e6);
    await app.quiet();
    await app.close("q");
    if (!existsSync(trace)) continue;
    for (const [name, at] of Object.entries((JSON.parse(readFileSync(trace, "utf8")) as { marks: Record<string, number> }).marks)) (marks[name] ??= []).push(at);
    rmSync(trace);
  }
  const parts = Object.entries(marks).map(([name, at]) => `${name} ${middle(at).toFixed(1)}`);
  console.log(`${program.split("/").at(-1)}: on screen ${middle(seen).toFixed(1)} (best ${Math.min(...seen).toFixed(1)}), cpu ${middle(cpu).toFixed(1)} (${middle(instructions).toFixed(0)}M instructions); inside: ${parts.join(", ")}`);
}
