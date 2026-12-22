import { cpus, loadavg } from "node:os";

/**
 * The highest 1-minute load a timing run should start under. The harness and the program take turns, so together they
 * need about one core. Apple's slower cores would distort times, so on a Mac the rest of the load has to leave one of
 * the fast cores free; elsewhere, one core of any kind.
 */
export function maxLoad(): number {
  if (process.platform === "darwin") {
    const fast = Number(Bun.spawnSync(["sysctl", "-n", "hw.perflevel0.logicalcpu"]).stdout.toString());
    if (fast > 1) return fast - 1;
  }
  return Math.max(1, cpus().length - 1);
}

export const load = (): number => loadavg()[0]!;
