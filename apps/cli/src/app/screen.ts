import type { CliRenderer } from "@opentui/core";

/** The terminal while the app has it. */
export interface Screen {
  renderer: CliRenderer;
  /** Call it once the app listens for keys. The ones pressed while quill was starting are passed on now. */
  ready(): void;
  /** Resolves to an exit code when a signal ends quill, and rejects when something in it broke. */
  ended: Promise<number>;
  /** Gives the terminal back as it was. Safe to call twice. */
  close(): Promise<void>;
}
export type OpenScreen = () => Promise<Screen>;

const SIGNALS = { SIGHUP: 129, SIGINT: 130, SIGQUIT: 131, SIGTERM: 143 } as const;

/** What a terminal answers when OpenTUI asks what it can do. OpenTUI has read these already. */
const REPLIES = /\x1b(?:[P_][^\x1b]*\x1b\\|\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[?>=]?[\d;:]*\$?[cRnuyt])/g;

/** How often in a row nothing may come from the terminal after a signal, how far apart quill looks, and how long it waits at most. */
const SILENT_LOOKS = 5;
const LOOK_MS = 5;
const LONGEST_MS = 500;

/** Resolves once what was typed before a signal has been read: the signal can overtake keys that are still waiting in the terminal. */
async function typedBefore(): Promise<void> {
  let silent = 0;
  const read = () => void (silent = 0);
  process.stdin.on("data", read);
  const end = performance.now() + LONGEST_MS;
  // One long wait isn't enough: on a busy machine its timer can be late, and run before the terminal is looked at.
  while (silent < SILENT_LOOKS && performance.now() < end) {
    silent++;
    await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
    await new Promise((resolve) => setImmediate(resolve));
  }
  process.stdin.off("data", read);
}

/** Opens the app's screen on the real terminal. */
export const openScreen: OpenScreen = async () => {
  // Before anything slow, so a key pressed while starting isn't echoed or held for a whole line.
  process.stdin.setRawMode?.(true);
  // OpenTUI drops what's pressed before anything listens to it.
  const early: Buffer[] = [];
  const keep = (data: Buffer | string) => void early.push(Buffer.from(data));
  process.stdin.on("data", keep);
  const { promise: ended, resolve, reject } = Promise.withResolvers<number>();
  ended.catch(() => {});
  const start = async () => {
    const { createCliRenderer } = await import("@opentui/core");
    return createCliRenderer({
      exitOnCtrlC: false,
      exitSignals: [],
      consoleMode: "disabled",
      openConsoleOnError: false,
      // Until #42 the terminal's own selection keeps working.
      useMouse: false,
      maxFps: 120,
    });
  };
  // Loading OpenTUI can fail too, when its library doesn't fit the system.
  const renderer = await start().catch((error: unknown) => {
    process.stdin.off("data", keep);
    process.stdin.pause();
    process.stdin.setRawMode?.(false);
    throw error;
  });

  /** The signal that came while another program had the terminal. */
  let whileLent: NodeJS.Signals | undefined;
  const handlers = Object.entries(SIGNALS).map(([name, code]) => {
    const signal = name as NodeJS.Signals;
    const handler = () => {
      if (renderer.controlState !== "explicit_suspended") return void typedBefore().then(() => resolve(code));
      // Ctrl+C in an editor reaches quill too, and is the editor's. Anything else ends quill as it would any program, once there's no text left to save.
      if (signal === "SIGINT") return;
      whileLent = signal;
      resolve(code);
    };
    process.on(signal, handler);
    return () => process.off(signal, handler);
  });
  // Without these, Bun would print the error on the app's screen and leave the terminal in raw mode.
  process.on("uncaughtException", reject);
  process.on("unhandledRejection", reject);
  // bin.ts exits at once when nobody reads the output any more. Here there may be text to save first.
  const outputs = [process.stdout, process.stderr].map((stream) => ({ stream, before: stream.listeners("error") as ((error: Error) => void)[] }));
  for (const { stream } of outputs) stream.removeAllListeners("error").on("error", reject);

  return {
    renderer,
    ended,
    ready() {
      process.stdin.off("data", keep);
      const keys = Buffer.concat(early.splice(0)).toString().replace(REPLIES, "");
      if (keys) process.stdin.emit("data", Buffer.from(keys));
    },
    async close() {
      process.stdin.off("data", keep);
      if (whileLent) {
        // The terminal isn't quill's to give back, and what has it would keep quill running.
        for (const remove of handlers) remove();
        process.kill(process.pid, whileLent);
        await new Promise(() => {});
      }
      renderer.destroy();
      await renderer.closed.catch(() => {});
      for (const remove of handlers) remove();
      process.off("uncaughtException", reject);
      process.off("unhandledRejection", reject);
      for (const { stream, before } of outputs) {
        stream.off("error", reject);
        for (const listener of before) stream.on("error", listener);
      }
    },
  };
};
