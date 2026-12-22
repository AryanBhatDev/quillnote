import { spawn, spawnSync } from "node:child_process";
import type { Env } from "./context.js";

/** Without a locale, as over some SSH connections, macOS's tools would turn every letter outside ASCII into "?". */
const utf8 = (env: Env, platform: NodeJS.Platform): Env => (platform === "darwin" ? { ...env, LC_ALL: "en_US.UTF-8" } : env);

/** Where the text went: the system clipboard, or the terminal's (OSC 52), when no clipboard tool is around (e.g. over SSH). */
export type Copied = "system" | "terminal";

export interface CopyOptions {
  env: Env;
  platform?: NodeJS.Platform;
  /** Writes raw bytes to the terminal, for the OSC 52 fallback. */
  write(sequence: string): void;
}

/** The clipboard tools to try on this platform, in order. */
function tools(platform: NodeJS.Platform, env: Env): string[][] {
  if (platform === "darwin") return [["pbcopy"]];
  if (platform === "win32") return [["clip"]];
  const list: string[][] = [];
  if (env.WAYLAND_DISPLAY) list.push(["wl-copy"]);
  if (env.DISPLAY) list.push(["xclip", "-selection", "clipboard"], ["xsel", "--clipboard", "--input"]);
  return list;
}

/**
 * Copies text to the clipboard: through the platform's clipboard tool, or, when
 * there's none that works, by asking the terminal to (OSC 52, which iTerm2,
 * kitty, WezTerm, Ghostty, Alacritty and Windows Terminal support, also over SSH).
 */
export async function copyText(text: string, { env, platform = process.platform, write }: CopyOptions): Promise<Copied> {
  for (const [command, ...args] of tools(platform, env)) {
    if (await pipeTo(command!, args, text, utf8(env, platform))) return "system";
  }
  write(osc52(text));
  return "terminal";
}

/** What's on the system clipboard, or undefined when no tool here can read it. Waits for the tool, so what's typed next stays after it. */
export function readClipboard(env: Env, platform: NodeJS.Platform = process.platform): string | undefined {
  const tools: string[][] =
    platform === "darwin" ? [["pbpaste"]]
    : platform === "win32" ? [["powershell", "-NoProfile", "-Command", "Get-Clipboard -Raw"]]
    : [...(env.WAYLAND_DISPLAY ? [["wl-paste", "--no-newline"]] : []), ...(env.DISPLAY ? [["xclip", "-selection", "clipboard", "-o"], ["xsel", "--clipboard", "--output"]] : [])];
  for (const [command, ...args] of tools) {
    const { status, stdout } = spawnSync(command!, args, { env: utf8(env, platform), encoding: "utf8", timeout: 2000, maxBuffer: 64_000_000, stdio: ["ignore", "pipe", "ignore"] });
    if (status === 0) return stdout;
  }
  return undefined;
}

/** The OSC 52 "set clipboard" sequence for text. */
export const osc52 = (text: string): string => `\u001b]52;c;${Buffer.from(text, "utf8").toString("base64")}\u0007`;

function pipeTo(command: string, args: string[], text: string, env: Env): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, { env, stdio: ["pipe", "ignore", "ignore"] });
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
      child.stdin.on("error", () => {});
      child.stdin.end(text);
    } catch {
      resolve(false);
    }
  });
}
