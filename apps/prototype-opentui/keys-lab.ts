// PROTOTYPE, throwaway (#33). How key times change as the program warms up: bun keys-lab.ts <prototype db> <program>...
import { loadavg } from "node:os";
import { Terminal } from "../../packages/bench/src/terminal.ts";
import { readFileSync } from "node:fs";

const [db, ...programs] = process.argv.slice(2);
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)]!;
for (const program of programs) {
  const trace = "/tmp/quill-prototype-keys.json";
  const app = new Terminal([program], {
    env: { PATH: process.env.PATH!, HOME: "/tmp", TERM: "xterm-256color", QUILL_DB: db!, QUILL_BENCH_TRACE: trace },
    cwd: "/tmp",
    columns: 120,
    rows: 40,
    timeout: 10_000,
  });
  await app.until("the first note", (screen) => screen.some((row) => row.includes("Ref-00000")));
  await app.quiet(300);
  const groups: string[] = [];
  const step = async (name: string, keys: string[]) => {
    for (let from = 0; from < keys.length; from += 50) {
      const before = app.usage();
      const seen: number[] = [];
      const some = keys.slice(from, from + 50);
      for (const key of some) seen.push((await app.press(name, key, () => true)).settled);
      const after = app.usage();
      groups.push(`  ${name} ${from + 1}-${from + some.length}: median ${middle(seen).toFixed(2)}, worst ${Math.max(...seen).toFixed(1)}, cpu ${((after.cpu - before.cpu) / some.length).toFixed(2)}, ${(((after.instructions ?? 0) - (before.instructions ?? 0)) / some.length / 1e6).toFixed(2)}M instructions`);
    }
  };
  await step("move", Array(200).fill("j"));
  await step("type", ["\r", "\r", "\x1b[A", ...Array.from("the quick brown fox jumps over the lazy dog and ".repeat(5))].slice(0, 200));
  await app.send("the list", "\x1b", () => true);
  await app.close("q");
  const { stages, saves } = JSON.parse(readFileSync(trace, "utf8")) as { stages: Record<string, number>[]; saves: number[] };
  for (const [name, some] of [["move", stages.slice(100, 200)], ["type", stages.slice(250, 400)]] as const) {
    groups.push(`  inside, ${name}, medians: ${["handled", "paint", "total"].map((part) => `${part} ${middle(some.map((s) => s[part]!)).toFixed(3)}`).join(", ")}; best total ${Math.min(...some.map((s) => s.total!)).toFixed(3)}`);
  }
  groups.push(`  saves: ${saves.map((ms) => ms.toFixed(1)).join(", ")}`);
  console.log(`${program.split("/").at(-1)}, load ${loadavg()[0]!.toFixed(1)}\n${groups.join("\n")}`);
}
process.exit();
