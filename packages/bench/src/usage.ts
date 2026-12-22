import { dlopen, FFIType, ptr } from "bun:ffi";
import { readdirSync, readFileSync } from "node:fs";

/** What a running process has used so far. */
export interface Usage {
  /** Processor time of all threads, in milliseconds. */
  cpu: number;
  /** Resident memory in bytes: everything in RAM, shared pages included. */
  rss: number;
  /** Linux only: the highest resident memory so far, in bytes. */
  peakRss?: number;
  /** macOS only: physical footprint in bytes, the number Activity Monitor shows. */
  footprint?: number;
  /** macOS only: instructions run. Barely affected by other work on the machine. */
  instructions?: number;
}

export const usage: (pid: number) => Usage = process.platform === "darwin" ? darwin() : linux;

function darwin(): (pid: number) => Usage {
  const lib = dlopen("/usr/lib/libSystem.B.dylib", {
    proc_pid_rusage: { args: [FFIType.i32, FFIType.i32, FFIType.ptr], returns: FFIType.i32 },
    mach_timebase_info: { args: [FFIType.ptr], returns: FFIType.i32 },
  });
  const timebase = new Uint32Array(2);
  lib.symbols.mach_timebase_info(ptr(timebase));
  const ticksToMs = timebase[0]! / timebase[1]! / 1e6;
  // struct rusage_info_v4 in <sys/resource.h>: a 16-byte uuid, then 64-bit fields.
  const info = new BigUint64Array(64);
  const field = (index: number) => Number(info[2 + index]!);
  return (pid) => {
    if (lib.symbols.proc_pid_rusage(pid, 4, ptr(info)) !== 0) throw new Error(`Can't read the usage of process ${pid}.`);
    return { cpu: (field(0) + field(1)) * ticksToMs, rss: field(6), footprint: field(7), instructions: field(29) };
  };
}

function linux(pid: number): Usage {
  let cpu = 0;
  for (const task of readdirSync(`/proc/${pid}/task`)) {
    try {
      cpu += Number(readFileSync(`/proc/${pid}/task/${task}/schedstat`, "utf8").split(" ")[0]) / 1e6;
    } catch {
      // The thread ended while we were reading.
    }
  }
  const status = readFileSync(`/proc/${pid}/status`, "utf8");
  const bytes = (name: string) => Number(new RegExp(`^${name}:\\s+(\\d+) kB`, "m").exec(status)?.[1] ?? 0) * 1024;
  return { cpu, rss: bytes("VmRSS"), peakRss: bytes("VmHWM") };
}
