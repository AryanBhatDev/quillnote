import type { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { createTestRenderer } from "@opentui/core/testing";
import { render } from "ink-testing-library";
import type { ReactElement } from "react";
import { run } from "../src/run.js";
import type { Screen } from "../src/app/screen.js";
import type { CapturedLine, Renderable } from "@opentui/core";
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
  /** The screen as last drawn, by the app or by a question that has taken its place ("" before anything is drawn). */
  screen(): string;
  /** Waits until the screen shows `text`, failing with the screen after 10s. */
  waitFor(text: string | RegExp): Promise<string>;
  /** Types keys or text, one write each, letting Ink handle each before the next. */
  press(...keys: string[]): Promise<void>;
  /** Resizes the terminal, as when the user drags the window. */
  resize(columns: number, rows: number): void;
  /** How many interactive screens are drawn right now (0 while quill has handed the terminal to an editor). */
  mounted(): number;
  /** How many times the app has drawn the screen. */
  frames(): number;
  /** What each text on the app's screen was last given, by the element that shows it. */
  texts(): Map<unknown, unknown>;
  /** Each row of the app's screen as runs of text with their styles. */
  spans(): CapturedLine[];
  /** How often quill has let go of the keyboard. A key typed then is shown on the screen and lost. */
  released(): number;
}

/**
 * Runs quill through `run()` as if in a real terminal: stdin and stdout are
 * TTYs. The app draws on OpenTUI's test renderer, and setup, prompts and the
 * classic view on ink-testing-library, so a test can read the screen and type
 * keys without knowing which of them has the terminal. Plain output still lands in `result`.
 */
export async function terminal(args: string[], options: TerminalOptions = {}): Promise<Terminal> {
  const home = options.home ?? (await tempDir());
  const screens: ReturnType<typeof render>[] = [];
  let app: Awaited<ReturnType<typeof createTestRenderer>> | undefined;
  let frames = 0;
  const appShown = () => app !== undefined && !app.renderer.isDestroyed && app.renderer.controlState !== "explicit_suspended";
  let mounted = 0;
  let released = 0;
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
    openScreen: async (): Promise<Screen> => {
      const setup = await createTestRenderer({ width: size.columns, height: size.rows, exitOnCtrlC: false, consoleMode: "disabled", useMouse: false });
      // Handing the terminal to a prompt needs it to have been set up, as createCliRenderer does.
      await setup.renderer.setupTerminal();
      setup.renderer.on("frame", () => void frames++);
      app = setup;
      return { renderer: setup.renderer, ready() {}, ended: new Promise(() => {}), close: () => setup.dispose() };
    },
    render: (tree: ReactElement) => {
      const instance = render(tree);
      screens.push(instance);
      mounted++;
      Object.assign(instance.stdin, { setRawMode: (on: boolean) => void (on || released++) });
      const unmount = instance.unmount;
      instance.unmount = () => {
        mounted--;
        unmount();
      };
      setSize(instance.stdout, size);
      return instance;
    },
  }).then((code) => ({ code, stdout: stdout.text(), stderr: stderr.text() }));

  let last = "";
  const screen = () => {
    if (!appShown()) return screens.at(-1)?.lastFrame() ?? "";
    try {
      last = app!.captureCharFrame();
    } catch (error) {
      // A frame is being drawn right now, so the last one is still what's shown.
      if (!String(error).includes("OutputBusy")) throw error;
    }
    return last;
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

  return {
    result,
    screen,
    async waitFor(text) {
      // These tests share a busy machine, and how fast the app is gets measured elsewhere.
      const deadline = Date.now() + 10_000;
      const matches = () => (typeof text === "string" ? screen().includes(text) : text.test(screen()));
      while (!matches()) {
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${String(text)}. Screen:\n${screen()}`);
        await tick();
      }
      return screen();
    },
    frames: () => frames,
    texts: () => {
      const found = new Map<unknown, unknown>();
      const visit = (element: Renderable) => {
        // Not instanceof: Vitest may load a second copy of OpenTUI.
        if ("content" in element) found.set(element, element.content);
        element.getChildren().forEach(visit);
      };
      visit(app!.renderer.root);
      return found;
    },
    spans: () => app!.captureSpans().lines,
    mounted: () => mounted + (appShown() ? 1 : 0),
    released: () => released,
    resize(columns, rows) {
      size.columns = columns;
      size.rows = rows;
      for (const instance of screens) setSize(instance.stdout, size);
      if (app && !app.renderer.isDestroyed) app.resize(columns, rows);
    },
    async press(...keys) {
      for (const key of keys) {
        // A screen that just appeared starts listening for keys in an effect, a moment after it's drawn.
        await tick();
        if (appShown()) {
          app!.renderer.stdin.emit("data", Buffer.from(key));
          await app!.flush();
          continue;
        }
        const current = screens.at(-1);
        if (!current) throw new Error("Nothing is on screen to type into.");
        current.stdin.write(key);
      }
    },
  };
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

/**
 * Under vitest stdout isn't a terminal, so Ink draws frames without any ANSI
 * styling. This turns Ink's styling on (the chalk instance Ink itself uses)
 * until the returned function is called, so a test can see bold, underline
 * and colour. quill's own NO_COLOR handling is unaffected.
 */
export async function withInkStyles(): Promise<() => void> {
  const fromInk = createRequire(createRequire(import.meta.url).resolve("ink"));
  const { default: chalk } = (await import(fromInk.resolve("chalk"))) as { default: { level: number } };
  const before = chalk.level;
  chalk.level = 3;
  return () => {
    chalk.level = before;
  };
}
