import type { Result, Scenario } from "./measure.ts";
import type { Size } from "./size.ts";
import type { Stats } from "./stats.ts";

export interface Report {
  label?: string;
  date: string;
  machine: { cpu: string; cores: number; memory: number; system: string; bun: string };
  /** The highest 1-minute load a run may start under before its times stop counting as evidence. */
  maxLoad: number;
  /** Started above that load anyway. */
  overridden: boolean;
  floor: Stats;
  runs: (Result & { size: Size })[];
}

/** The spec's limits (issue #32), in milliseconds and bytes. "Never over" and "under" apply to the worst time. */
const LIMITS = { key: { median: 1, worst: 8 }, search: { worst: 10 }, open: { worst: 10 }, startup: { median: 100 }, memory: 150e6 };

function limitFor(scenario: string): { median?: number; worst?: number } {
  if (scenario === "search") return LIMITS.search;
  if (scenario === "move" || scenario.startsWith("type")) return LIMITS.key;
  return LIMITS.open;
}

/**
 * What a shared, noisy machine can prove: if even the best of many tries is
 * over a limit, the program is too slow, whatever else was running. Medians and
 * worst times are judged on the reference machine. Memory is compared as it is.
 * In a search every key asks for something else, and one that changes nothing
 * is quick in any program, so there each key counts at its own best.
 *
 * `known` maps a check ("startup", "search", "memory") to the ticket that will
 * bring it under its limit. Those are listed but aren't failures. An entry
 * without a ticket number doesn't count.
 */
export function certainlyOver({ runs }: Pick<Report, "runs">, known: Record<string, string>): { failures: string[]; known: string[]; fixed: string[] } {
  const over = new Map<string, string>();
  const checked = new Set<string>();
  const check = (name: string, isOver: boolean, text: string) => {
    checked.add(name);
    if (isOver) over.set(name, `${name}: ${text}`);
  };
  const time = (name: string, best: number, { median = Infinity, worst = Infinity }: { median?: number; worst?: number }) => {
    const limit = Math.min(median, worst);
    check(name, !(best < limit), `the best time was ${ms(best)} ms, and the limit is ${limit} ms`);
  };
  for (const run of runs) {
    time("startup", run.startup.ms.best, LIMITS.startup);
    time("first key", run.startup.firstKey.best, { worst: LIMITS.key.worst });
    for (const s of run.scenarios) time(s.name, s.name === "search" ? s.slowestKey : s.ms.best, limitFor(s.name));
    check("memory", !(run.memory.peakRss < LIMITS.memory), `the peak was ${mb(run.memory.peakRss)}, and the limit is ${mb(LIMITS.memory)}`);
  }
  const entries = [...over];
  const hasTicket = (name: string) => /#\d+/.test(known[name] ?? "");
  return {
    failures: entries.filter(([name]) => !hasTicket(name)).map(([, text]) => text),
    known: entries.filter(([name]) => hasTicket(name)).map(([name, text]) => `${text} (${known[name]})`),
    fixed: Object.keys(known).filter((name) => checked.has(name) && !over.has(name)),
  };
}

const ms = (value: number) => (value < 10 ? value.toFixed(2) : value.toFixed(0));
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;
const load = (values: number[]) => values[0]!.toFixed(1);

function verdict(times: Stats, limit: { median?: number; worst?: number }): string {
  const over = (limit.median !== undefined && times.median >= limit.median) || (limit.worst !== undefined && times.worst > limit.worst);
  return over ? "over" : "ok";
}

export function markdown({ label, date, machine, maxLoad, overridden, floor, runs }: Report): string {
  const lines: string[] = [
    `# Benchmark${label ? `: ${label}` : ""}`,
    "",
    `${date}. ${machine.cpu}, ${machine.cores} cores, ${(machine.memory / 2 ** 30).toFixed(0)} GB, ${machine.system}. Harness on Bun ${machine.bun}.`,
    `Floor (the same timing for \`cat\`): median ${ms(floor.median)} ms, p95 ${ms(floor.p95)} ms, worst ${ms(floor.worst)} ms. Included in every time below.`,
  ];
  // The benchmark itself adds about 1 to the load by the end of a run.
  const busy = runs.filter((run) => run.load.before[0]! > maxLoad + 1 || run.load.after[0]! > maxLoad + 1);
  if (overridden || busy.length) {
    lines.push("", `**Provisional:** ${overridden ? `started on a busy machine (load over ${maxLoad}); ` : ""}it was busy during ${busy.length} of ${runs.length} runs (load over ${maxLoad + 1}).`);
  }
  lines.push("", "## Times (ms)", "", "| Program | Notes | What | Median | p95 | Worst | Keys | CPU per key | Load | Limit |", "|---|---|---|---|---|---|---|---|---|---|");
  for (const run of runs) {
    const row = (what: string, times: Stats, cpu: string, result: string) =>
      `| ${run.target} | ${run.count} | ${what} | ${ms(times.median)} | ${ms(times.p95)} | ${ms(times.worst)} | ${times.n} | ${cpu} | ${load(run.load.before)} | ${result} |`;
    lines.push(row("startup", run.startup.ms, `${ms(run.startup.cpu.median)} per launch`, verdict(run.startup.ms, LIMITS.startup)));
    lines.push(row("first key after startup", run.startup.firstKey, "", verdict(run.startup.firstKey, { worst: LIMITS.key.worst })));
    for (const s of run.scenarios) lines.push(row(s.name, s.ms, cpuOf(s), verdict(s.ms, limitFor(s.name))));
    if (run.inside) lines.push(row("inside: every key, as the program times it", run.inside, "", ""));
  }
  lines.push("", "## Memory and size", "", "| Program | Notes | Ready | End | Peak | Footprint at end | Limit | Installed | gzip -9 |", "|---|---|---|---|---|---|---|---|---|");
  for (const { target, count, memory, size } of runs) {
    lines.push(
      `| ${target} | ${count} | ${mb(memory.ready.rss)} | ${mb(memory.end.rss)} | ${mb(memory.peakRss)} | ${memory.end.footprint ? mb(memory.end.footprint) : "-"} | ${memory.peakRss < LIMITS.memory ? "ok" : "over"} | ${mb(size.bytes)} | ${mb(size.gzipped)} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

function cpuOf(s: Scenario): string {
  return `${ms(s.cpuPerKey)}${s.instructionsPerKey ? ` (${(s.instructionsPerKey / 1e6).toFixed(1)}M instructions)` : ""}`;
}
