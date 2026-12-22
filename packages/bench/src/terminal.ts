import xterm from "@xterm/headless";
import { type Usage, usage } from "./usage.ts";

const now = () => Bun.nanoseconds() / 1e6;

export interface Pressed {
  /** Milliseconds from sending the key until the expected change was on screen. */
  visible: number;
  /** Milliseconds from sending the key until the last output that followed it. */
  settled: number;
}

/** The screen as rows of text, without trailing spaces. */
export type Screen = string[];

/**
 * A program running in a real pseudo-terminal, with an emulator showing what a user would see. Every read is stamped
 * when it arrives and only then parsed, so the emulator's work isn't in the times.
 */
export class Terminal {
  readonly started = now();
  #screen: InstanceType<typeof xterm.Terminal>;
  #child: Bun.Subprocess;
  #unread: { at: number; data: Uint8Array }[] = [];
  #lastOutput = 0;
  #wake: (() => void) | undefined;
  #exited = false;
  #timeout: number;

  constructor(command: string[], options: { env: Record<string, string>; cwd: string; columns: number; rows: number; timeout: number }) {
    this.#timeout = options.timeout;
    this.#screen = new xterm.Terminal({ cols: options.columns, rows: options.rows, allowProposedApi: true, scrollback: 0, logLevel: "off" });
    // Answers to the program's questions about the terminal, as a real one would send.
    this.#screen.onData((answer) => this.#child.terminal!.write(answer));
    this.started = now();
    this.#child = Bun.spawn(command, {
      env: options.env,
      cwd: options.cwd,
      terminal: {
        cols: options.columns,
        rows: options.rows,
        data: (_terminal, data) => {
          this.#lastOutput = now();
          // Bun may reuse the buffer.
          this.#unread.push({ at: this.#lastOutput, data: data.slice() });
          this.#wake?.();
        },
      },
    });
    void this.#child.exited.then(() => {
      this.#exited = true;
      this.#wake?.();
    });
  }

  usage(): Usage {
    return usage(this.#child.pid);
  }

  screen(): Screen {
    const buffer = this.#screen.buffer.active;
    return Array.from({ length: this.#screen.rows }, (_, row) => buffer.getLine(buffer.baseY + row)?.translateToString(true, 0, this.#screen.cols) ?? "");
  }

  /** Waits until `done` accepts the screen. Resolves to the arrival time of the output that made it so. */
  async until(what: string, done: (screen: Screen) => boolean, { batch = false } = {}): Promise<number> {
    const deadline = now() + this.#timeout;
    for (;;) {
      // Reading in batches keeps the emulator from delaying the next read of the same frame.
      if (batch && this.#unread.length) await Bun.sleep(1);
      while (this.#unread.length) {
        const { at, data } = this.#unread.shift()!;
        this.#write(data);
        if (done(this.screen())) return at;
      }
      const left = deadline - now();
      if (this.#exited || left <= 0) {
        const why = this.#exited ? "the program exited" : `nothing after ${this.#timeout} ms`;
        throw new Error(`Waiting for ${what}: ${why}. The screen was:\n${this.screen().join("\n")}`);
      }
      await this.#output(left);
    }
  }

  /** Sends a key and times the change it should make. */
  async press(what: string, keys: string, done: (screen: Screen) => boolean): Promise<Pressed> {
    const sent = now();
    this.#child.terminal!.write(keys);
    const visible = (await this.until(what, done, { batch: true })) - sent;
    await this.quiet();
    return { visible, settled: this.#lastOutput - sent };
  }

  /**
   * Sends a key that isn't timed and waits for its effect. When the screen already shows it, the key isn't sent: with
   * nothing to wait for, it could still be unread when the next key arrives, and 0.2 ignores keys that arrive together.
   */
  async send(what: string, keys: string, done: (screen: Screen) => boolean): Promise<void> {
    if (done(this.screen())) return;
    this.#child.terminal!.write(keys);
    await this.until(what, done);
    await this.quiet();
  }

  /** Sends keys with no effect that could be recognised on every program's screen, and gives them time. */
  async sendBlind(keys: string, ms = 100): Promise<void> {
    this.#child.terminal!.write(keys);
    await this.quiet(ms);
  }

  resize(columns: number, rows: number): void {
    this.#screen.resize(columns, rows);
    this.#child.terminal!.resize(columns, rows);
  }

  /** Whether the program has the alternate screen open, as full-screen programs do. */
  fullScreen(): boolean {
    return this.#screen.buffer.active.type === "alternate";
  }

  kill(signal: NodeJS.Signals): void {
    this.#child.kill(signal);
  }

  /** Closes the terminal under the program, as when its window is closed, and waits for the program to end. */
  async hangUp(): Promise<void> {
    this.#child.terminal!.close();
    const ended = await Promise.race([this.#child.exited.then(() => true), Bun.sleep(this.#timeout).then(() => false)]);
    if (!ended) throw new Error(`The program is still running ${this.#timeout} ms after its terminal closed.`);
  }

  /** Waits for the program to end by itself. Resolves to its exit code, or null when a signal ended it. */
  async exit(): Promise<number | null> {
    const ended = await Promise.race([this.#child.exited.then(() => true), Bun.sleep(this.#timeout).then(() => false)]);
    if (!ended) throw new Error(`The program is still running after ${this.#timeout} ms. The screen was:\n${this.screen().join("\n")}`);
    await this.quiet();
    return this.#child.signalCode ? null : this.#child.exitCode;
  }

  /** Waits until the program has written nothing for `ms`, and shows everything it wrote. */
  async quiet(ms = 25): Promise<void> {
    const since = now();
    for (;;) {
      const left = Math.max(since, this.#lastOutput) + ms - now();
      if (left <= 0) break;
      await Bun.sleep(left);
    }
    for (const { data } of this.#unread.splice(0)) this.#write(data);
  }

  /** Asks the program to quit, stopping it if it doesn't. Resolves to its highest resident memory in bytes. */
  async close(quit: string): Promise<number> {
    if (!this.#exited) this.#child.terminal!.write(quit);
    const stop = setTimeout(() => this.#child.kill("SIGKILL"), 2_000);
    await this.#child.exited;
    clearTimeout(stop);
    this.#child.terminal!.close();
    this.#screen.dispose();
    return this.#child.resourceUsage()?.maxRSS ?? 0;
  }

  #write(data: Uint8Array): void {
    // The public write() parses on a later tick, which would hide which output made the difference.
    (this.#screen as unknown as { _core: { writeSync(data: Uint8Array): void } })._core.writeSync(data);
  }

  async #output(timeout: number): Promise<void> {
    if (this.#unread.length || this.#exited) return;
    const { promise, resolve } = Promise.withResolvers<void>();
    this.#wake = resolve;
    const timer = setTimeout(resolve, timeout);
    await promise;
    clearTimeout(timer);
    this.#wake = undefined;
  }
}
