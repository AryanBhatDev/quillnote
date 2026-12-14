import { spawn } from "node:child_process";
import type { Env } from "./context.js";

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
    if (await pipeTo(command!, args, text, env)) return "system";
  }
  write(osc52(text));
  return "terminal";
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
