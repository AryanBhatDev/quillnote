import { EventEmitter } from "node:events";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { render as inkRender } from "ink";
import type { ReactElement } from "react";
import { run } from "../src/run.js";
import type { RenderOptions } from "../src/ui/kit/index.js";
import { collect, tempDir, type Result } from "./helpers.js";

/** Raw key sequences a terminal sends. */
export const KEY = {
  enter: "\r",
  up: "\u001b[A",
  down: "\u001b[B",
  left: "\u001b[D",
  right: "\u001b[C",
  tab: "\t",
  backspace: "\u007f",
  escape: "\u001b",
  ctrlC: "\u0003",
  ctrlU: "\u0015",
  pageUp: "\u001b[5~",
  pageDown: "\u001b[6~",
  home: "\u001b[H",
  end: "\u001b[F",
} as const;

export interface TerminalOptions {
  env?: Record<string, string | undefined>;
  home?: string;
  cwd?: string;
  /** Terminal size. Defaults to 100×30. */
  columns?: number;
  rows?: number;
}

export interface Terminal {
  /** Resolves when quill exits. */
  result: Promise<Result>;
  /** The screen as Ink last drew it ("" before anything is drawn). */
  screen(): string;
  /** Waits until the screen shows `text`, failing with the screen after 2s. */
  waitFor(text: string | RegExp): Promise<string>;
  /** Types keys or text, one write each, letting Ink handle each before the next. */
  press(...keys: string[]): Promise<void>;
  /** Resizes the terminal, as when the user drags the window. */
  resize(columns: number, rows: number): void;
  /** The terminal's modes right now: whether quill has it in raw mode and on the alternate screen. */
  tty(): TtyState;
}

export interface TtyState {
  rawMode: boolean;
  alternateScreen: boolean;
}

/**
 * Runs quill through `run()` as if in a real terminal: stdin and stdout are
 * TTYs, and interactive screens are drawn by ink-testing-library, so a test
 * can read the screen and type keys. Plain output still lands in `result`.
 */
export async function terminal(args: string[], options: TerminalOptions = {}): Promise<Terminal> {
  const home = options.home ?? (await tempDir());
  const screens: ReturnType<typeof render>[] = [];
  const tty: TtyState = { rawMode: false, alternateScreen: false };
  const size = { columns: options.columns ?? 100, rows: options.rows ?? 30 };
  const stdin = Object.assign(new PassThrough(), { isTTY: true });
  const stdout = collect();
  const stderr = collect();
  const result = run({
    argv: args,
    env: { HOME: home, XDG_CONFIG_HOME: join(home, ".config"), NO_COLOR: "1", ...options.env },
    stdin,
    stdout: stdout.stream,
    stderr: stderr.stream,
    isTTY: true,
    cwd: options.cwd ?? home,
    render: (tree: ReactElement, renderOptions?: RenderOptions) => {
      const instance = render(tree, tty, renderOptions);
      screens.push(instance);
      setSize(instance.stdout, size);
      return instance;
    },
  }).then((code) => ({ code, stdout: stdout.text(), stderr: stderr.text() }));

  const screen = () => screens.at(-1)?.lastFrame() ?? "";
  const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

  return {
    result,
    screen,
    async waitFor(text) {
      const deadline = Date.now() + 2000;
      const matches = () => (typeof text === "string" ? screen().includes(text) : text.test(screen()));
      while (!matches()) {
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${String(text)}. Screen:\n${screen()}`);
        await tick();
      }
      return screen();
    },
    resize(columns, rows) {
      size.columns = columns;
      size.rows = rows;
      for (const instance of screens) setSize(instance.stdout, size);
    },
    async press(...keys) {
      for (const key of keys) {
        // A screen that just appeared starts listening for keys in an effect, a moment after it's drawn.
        await tick();
        const current = screens.at(-1);
        if (!current) throw new Error("Nothing is on screen to type into.");
        current.stdin.write(key);
      }
    },
    tty: () => ({ ...tty }),
  };
}

const ALT_SCREEN_ON = "\u001b[?1049h";
const ALT_SCREEN_OFF = "\u001b[?1049l";
/** Cursor, erase and mode sequences Ink writes between frames. */
const CONTROL = /\u001b\[[0-9;?<>=]*[A-Za-z]/g;

/**
 * Ink drawing into fake terminal streams, like ink-testing-library but as a
 * real interactive TTY: stdout says it's a TTY (so full screens use the
 * alternate screen and `suspendTerminal` really hands the terminal over), and
 * stdin records raw mode. `tty` tracks both modes as Ink switches them.
 */
function render(tree: ReactElement, tty: TtyState, options: RenderOptions = {}) {
  const stdout = new FakeStdout(tty);
  const stdin = new FakeStdin(tty);
  const instance = inkRender(tree, {
    stdout: stdout as unknown as NodeJS.WriteStream,
    stderr: new FakeStdout({ rawMode: false, alternateScreen: false }) as unknown as NodeJS.WriteStream,
    stdin: stdin as unknown as NodeJS.ReadStream,
    // Every frame is written whole, so the last write is the screen.
    debug: true,
    interactive: true,
    exitOnCtrlC: false,
    patchConsole: false,
    alternateScreen: options.fullScreen ?? false,
  });
  return { ...instance, stdout, stdin, lastFrame: () => stdout.frame };
}

class FakeStdout extends EventEmitter {
  readonly isTTY = true;
  frame: string | undefined;
  constructor(private readonly tty: TtyState) {
    super();
  }
  write = (data: string) => {
    if (data.includes(ALT_SCREEN_ON)) this.tty.alternateScreen = true;
    if (data.includes(ALT_SCREEN_OFF)) this.tty.alternateScreen = false;
    // Mode switches and erases aren't frames.
    if (data === "" || data.replace(CONTROL, "") !== "") this.frame = data.replace(CONTROL, "");
    return true;
  };
}

class FakeStdin extends EventEmitter {
  readonly isTTY = true;
  private data: string | null = null;
  constructor(private readonly tty: TtyState) {
    super();
  }
  write = (data: string) => {
    this.data = data;
    this.emit("readable");
    this.emit("data", data);
  };
  read = () => {
    const { data } = this;
    this.data = null;
    return data;
  };
  setRawMode(on: boolean) {
    this.tty.rawMode = on;
  }
  setEncoding() {}
  resume() {}
  pause() {}
  ref() {}
  unref() {}
}

/**
 * ink-testing-library's stdout is always 100 columns with no rows (so Ink would
 * guess the rows from the real terminal). Pin both, then announce it the way a
 * terminal does, so `useWindowSize` redraws.
 */
function setSize(stdout: EventEmitter, size: { columns: number; rows: number }): void {
  Object.defineProperty(stdout, "columns", { value: size.columns, configurable: true });
  Object.defineProperty(stdout, "rows", { value: size.rows, configurable: true });
  stdout.emit("resize");
}
