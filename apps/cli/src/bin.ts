import type { ReadStream } from "node:tty";
import { run } from "./run.js";

// The only place that touches `process`: everything else goes through run().

// When whatever reads quill's output stops early (`quill list | head -1`), the
// next write fails with EPIPE. That's the reader saying it has enough, not an
// error, so stop quietly the way other command-line tools do.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") process.exit(0);
    throw error;
  });
}

if (process.stdin.isTTY) keepEarlyKeys(process.stdin);

process.exitCode = await run({
  argv: process.argv.slice(2),
  env: process.env,
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr,
  isTTY: Boolean(process.stdout.isTTY),
  cwd: process.cwd(),
});

/**
 * Ink calls ref() and then setRawMode(true). In Bun 1.5 ref() already starts
 * reading, and a key pressed before raw mode is then held back until the next
 * one: `quill` followed quickly by `j` did nothing. So ref() waits for raw mode.
 */
function keepEarlyKeys(stdin: ReadStream): void {
  const ref = stdin.ref.bind(stdin);
  const setRawMode = stdin.setRawMode.bind(stdin);
  let waiting = false;
  stdin.ref = () => {
    if (stdin.isRaw) ref();
    else waiting = true;
    return stdin;
  };
  stdin.setRawMode = (on) => {
    setRawMode(on);
    if (on && waiting) {
      waiting = false;
      ref();
    }
    return stdin;
  };
}
