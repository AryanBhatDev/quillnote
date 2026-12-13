#!/usr/bin/env node
import { run } from "./run.js";

// The only place that touches `process`: everything else goes through run().

// node:sqlite prints an ExperimentalWarning on Node 22 when it loads (lazily, in the SQLite store).
// It isn't actionable for quill users, so drop that one warning and pass every other through.
const emitWarning = process.emitWarning.bind(process);
process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const message = typeof warning === "string" ? warning : warning.message;
  if (message.startsWith("SQLite is an experimental feature")) return;
  return (emitWarning as (...args: unknown[]) => void)(warning, ...rest);
}) as typeof process.emitWarning;

process.exitCode = await run({
  argv: process.argv.slice(2),
  env: process.env,
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr,
  isTTY: Boolean(process.stdout.isTTY),
  cwd: process.cwd(),
});
