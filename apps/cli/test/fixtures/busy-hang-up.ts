import { writeFileSync } from "node:fs";
import { join } from "node:path";

// quill, busy for a second after ctrl+g and then hung up, so what's typed meanwhile is still unread when the signal comes.
process.stdin.prependListener("data", (data: Buffer | string) => {
  if (!data.toString().includes("\x07")) return;
  writeFileSync(join(process.env.HOME!, "busy"), "");
  const end = performance.now() + 1000;
  while (performance.now() < end);
  process.emit("SIGHUP", "SIGHUP");
});
await import("../../src/bin.js");
