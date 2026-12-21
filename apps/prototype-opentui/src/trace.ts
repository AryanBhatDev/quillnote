// PROTOTYPE, throwaway (#33). Times each key from the read that delivered it to its frame having been written.
import { writeFileSync } from "node:fs";
import type { CliRenderer } from "@opentui/core";

const path = process.env.QUILL_BENCH_TRACE;
const keys: number[] = [];
const saves: number[] = [];
/** Per key: read to handler done (state, SQLite and, with Core, setting the changed content); painting; the whole. */
const stages: { handled: number; paint: number; total: number }[] = [];
let handledAt = 0;
const marks: Record<string, number> = {};
let pressed: number | undefined;

/** Milliseconds since the process started, for the startup breakdown. */
export function mark(name: string): void {
  marks[name] ??= performance.now();
}

export function handled(): void {
  handledAt = performance.now();
}

export function saved(ms: number): void {
  saves.push(ms);
}

export function trace(renderer: CliRenderer): void {
  if (path) {
    process.stdin.prependListener("data", () => {
      pressed = performance.now();
    });
  }
  renderer.on("frame", () => {
    mark("first frame");
    if (pressed !== undefined) {
      const total = performance.now() - pressed;
      keys.push(total);
      stages.push({ handled: handledAt - pressed, paint: renderer.lastSceneTimeMs, total });
    }
    pressed = undefined;
  });
}

export function writeTrace(): void {
  if (path) writeFileSync(path, JSON.stringify({ keys, saves, stages, marks }));
}
