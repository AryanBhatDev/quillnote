#!/usr/bin/env node
import { run } from "./run.js";

// The only place that touches `process`: everything else goes through run().
process.exitCode = await run({
  argv: process.argv.slice(2),
  env: process.env,
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr,
  isTTY: Boolean(process.stdout.isTTY),
  cwd: process.cwd(),
});
