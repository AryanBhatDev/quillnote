import type { CliRenderer } from "@opentui/core";

/** The terminal while the app has it. */
export interface Screen {
  renderer: CliRenderer;
  /** Resolves to an exit code when a signal ends quill, and rejects when something in it broke. */
  ended: Promise<number>;
  /** Gives the terminal back as it was. Safe to call twice. */
  close(): Promise<void>;
}
export type OpenScreen = () => Promise<Screen>;

const SIGNALS = { SIGHUP: 129, SIGINT: 130, SIGQUIT: 131, SIGTERM: 143 } as const;

/** Opens the app's screen on the real terminal. */
export const openScreen: OpenScreen = async () => {
  // Before anything slow, so a key pressed while starting isn't echoed or held for a whole line.
  process.stdin.setRawMode?.(true);
  const { createCliRenderer } = await import("@opentui/core");
  const { promise: ended, resolve, reject } = Promise.withResolvers<number>();
  ended.catch(() => {});
  const renderer = await createCliRenderer({
    exitOnCtrlC: false,
    exitSignals: [],
    consoleMode: "disabled",
    openConsoleOnError: false,
    // Until #42 the terminal's own selection keeps working.
    useMouse: false,
    maxFps: 120,
  }).catch((error: unknown) => {
    process.stdin.setRawMode?.(false);
    throw error;
  });

  const handlers = Object.entries(SIGNALS).map(([name, code]) => {
    const signal = name as NodeJS.Signals;
    const handler = () => {
      if (renderer.controlState !== "explicit_suspended") return resolve(code);
      // Ctrl+C in an editor reaches quill too, and is the editor's. Anything else ends quill as it would any program.
      if (signal === "SIGINT") return;
      process.off(signal, handler);
      process.kill(process.pid, signal);
    };
    process.on(signal, handler);
    return () => process.off(signal, handler);
  });
  // Without these, Bun would print the error on the app's screen and leave the terminal in raw mode.
  process.on("uncaughtException", reject);
  process.on("unhandledRejection", reject);

  return {
    renderer,
    ended,
    async close() {
      renderer.destroy();
      await renderer.closed.catch(() => {});
      for (const remove of handlers) remove();
      process.off("uncaughtException", reject);
      process.off("unhandledRejection", reject);
    },
  };
};
