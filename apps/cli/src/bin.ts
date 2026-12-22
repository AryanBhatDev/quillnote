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

process.exitCode = await run({
  argv: process.argv.slice(2),
  env: process.env,
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr,
  isTTY: Boolean(process.stdout.isTTY),
  cwd: process.cwd(),
});
