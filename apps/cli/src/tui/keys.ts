import type { Key } from "ink";

/** What a key asks the browser to do. */
export type Command = { type: "move"; by: number | "page-up" | "page-down" | "first" | "last" } | { type: "quit" };

/**
 * The footer: every action, always visible. `n`, `e`, `d` and `/` arrive in
 * #18/#19; they're shown now so the footer never changes shape.
 */
export const FOOTER_KEYS = [
  ["n", "new"],
  ["e", "edit"],
  ["d", "delete"],
  ["/", "search"],
  ["q", "quit"],
] as const;

/** Maps a key press in the notes list to a command, or undefined if the key does nothing. */
export function commandFor(input: string, key: Key): Command | undefined {
  if (key.ctrl && input === "c") return { type: "quit" };
  if (input === "q") return { type: "quit" };
  return undefined;
}
