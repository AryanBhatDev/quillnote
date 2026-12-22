import type { Readable, Writable } from "node:stream";
import type { ReadStream } from "node:tty";
import { commands } from "./commands/index.js";
import { listCommand } from "./commands/list.js";
import { resolveConfig } from "./config.js";
import type { Context, Env } from "./context.js";
import { Cancelled, ExitCode, QuillError, UsageError } from "./errors.js";
import pkg from "../package.json" with { type: "json" };
import { printCommandHelp, printHelp } from "./help.js";
import { closest } from "./suggest.js";
import type { OpenScreen } from "./app/screen.js";
import type { Notes } from "./store/notes.js";
import { openOrMove } from "./upgrade.js";
import { output, useColor } from "./ui/format.js";
import type { Renderer, Ui } from "./ui/kit/index.js";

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
  /** Draws interactive screens. Defaults to Ink on stdin/stdout; tests pass ink-testing-library's render. */
  render?: Renderer;
  /** Opens the screen the notes app draws on. Defaults to the real terminal; tests pass one in memory. */
  openScreen?: OpenScreen;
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
  // Questions need a keyboard and a screen: both stdin and stdout must be a terminal.
  const interactive = options.isTTY && (options.stdin as Readable & { isTTY?: boolean }).isTTY === true;
  const ui: Ui = { color, render: options.render ?? inkRenderer(options) };
  // The interfaces load only when they're shown: Ink, OpenTUI and React take longer to start than `quill list` takes to run.
  const setup = interactive ? async () => (await import("./setup/setup.js")).runSetup(ui, options.env, options.cwd, stdout) : undefined;

  let notes: Notes | undefined;
  const ctx: Context = {
    env: options.env,
    stdin: options.stdin,
    stdout,
    stderr,
    isTTY: options.isTTY,
    interactive,
    ui,
    cwd: options.cwd,
    store: async () => (notes ??= await openOrMove(ctx, await resolveConfig(options.env, options.cwd, setup))),
  };

  try {
    const [name, ...args] = argv;
    // Bare `quill`: the notes app on a terminal (setting up first if needed), else the plain list.
    if (name === undefined) return interactive ? await (await import("./app/index.js")).openApp(ctx, options.openScreen) : await listCommand.run(ctx, []);
    // The 0.2 interface, until everything in it has moved (#40).
    if (name === "--classic" && args.length === 0 && interactive) return await (await import("./tui/index.js")).browse(ctx);
    if (isHelp(name)) {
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
    return await command.run(ctx, args);
  } catch (error) {
    if (error instanceof Cancelled) {
      stderr.line(error.message);
      return ExitCode.cancelled;
    }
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
  } finally {
    const notice = notes?.notice();
    if (notice) stderr.line(notice);
    notes?.close();
  }
}

function unknownCommand(name: string): UsageError {
  const guess = closest(name, commands.map((c) => c.name));
  const all = "Run quill --help to see all commands.";
  return new UsageError(`Unknown command "${name}".`, guess ? `Did you mean quill ${guess}? ${all}` : all);
}

function inkRenderer(options: RunOptions): Renderer {
  const stdin = options.stdin as Readable & Partial<Pick<ReadStream, "isTTY" | "setRawMode">>;
  return async (tree, { fullScreen = false } = {}) => {
    // Ink draws first and asks for raw mode a moment later. A key pressed in
    // between went to the terminal's line editor: Enter did nothing, and Ctrl+C
    // killed quill instead of cancelling. Ink turns raw mode off again itself.
    if (stdin.isTTY) stdin.setRawMode?.(true);
    const { render } = await import("ink");
    return render(tree, {
      alternateScreen: fullScreen,
      stdin: options.stdin,
      stdout: options.stdout,
      stderr: options.stderr,
      exitOnCtrlC: false,
      patchConsole: false,
    });
  };
}

const isHelp = (arg: string) => arg === "--help" || arg === "-h";
