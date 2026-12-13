import type { Readable, Writable } from "node:stream";
import { commands } from "./commands/index.js";
import { type Env, openStore } from "./context.js";
import { ExitCode, QuillError, UsageError } from "./errors.js";
import pkg from "../package.json" with { type: "json" };
import { printCommandHelp, printHelp } from "./help.js";
import { closest } from "./suggest.js";
import { output, useColor } from "./ui/format.js";

export interface RunOptions {
  /** Arguments after the program name, e.g. `["new", "Buy milk"]`. */
  argv: string[];
  env: Env;
  stdin: Readable;
  stdout: Writable;
  stderr: Writable;
  isTTY: boolean;
  /** The folder quill runs in, for relative paths. The bin passes process.cwd(). */
  cwd: string;
}

/**
 * The single program entry. The bin only wires `process` into this; tests call
 * it directly. Resolves to the exit code: 0 success, 1 user error, 2 usage error.
 */
export async function run(options: RunOptions): Promise<number> {
  const color = useColor(options.env, options.isTTY);
  const stdout = output(options.stdout, color);
  const stderr = output(options.stderr, color);
  const debug = options.argv.includes("--debug");
  const argv = options.argv.filter((arg) => arg !== "--debug");

  try {
    const [name, ...args] = argv;
    if (name === undefined || isHelp(name)) {
      printHelp(stdout, commands);
      return ExitCode.ok;
    }
    if (name === "--version" || name === "-v") {
      stdout.line(pkg.version);
      return ExitCode.ok;
    }
    const command = commands.find((c) => c.name === name);
    if (!command) throw unknownCommand(name);
    if (args.some(isHelp)) {
      printCommandHelp(stdout, command);
      return ExitCode.ok;
    }
    return await command.run(
      {
        env: options.env,
        stdin: options.stdin,
        stdout,
        stderr,
        isTTY: options.isTTY,
        cwd: options.cwd,
        store: () => openStore(options.env, options.cwd),
      },
      args,
    );
  } catch (error) {
    if (error instanceof QuillError) {
      stderr.failure(error.message, error.hint, error.details);
      if (debug && error.stack) stderr.raw(`\n${error.stack}\n`);
      return error instanceof UsageError ? ExitCode.usage : ExitCode.error;
    }
    const message = error instanceof Error ? error.message : String(error);
    stderr.failure(
      `Something went wrong: ${message}`,
      debug ? "The details are below." : "Run the command again with --debug to see the details.",
    );
    if (debug && error instanceof Error && error.stack) stderr.raw(`\n${error.stack}\n`);
    return ExitCode.error;
  }
}

function unknownCommand(name: string): UsageError {
  const guess = closest(name, commands.map((c) => c.name));
  const all = "Run quill --help to see all commands.";
  return new UsageError(`Unknown command "${name}".`, guess ? `Did you mean quill ${guess}? ${all}` : all);
}

const isHelp = (arg: string) => arg === "--help" || arg === "-h";
