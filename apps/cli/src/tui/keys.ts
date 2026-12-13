import type { Key } from "ink";

/** What a key asks the browser to do. */
export type Command =
  /** Move the selection by rows; ±Infinity goes to the first or last note. */
  | { type: "move"; by: number }
  /** Move by one list height (it depends on the window, so the browser resolves it). */
  | { type: "page"; direction: 1 | -1 }
  | { type: "quit" }
  /** #19: write a note in the TUI, open the selected one in the editor, delete it. */
  | { type: "new" }
  | { type: "edit" }
  | { type: "delete" };

/**
 * The footer: every action, always visible (`/` arrives with #18; it's shown
 * now so the footer never changes shape).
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
  if (input === "n") return { type: "new" };
  if (input === "e") return { type: "edit" };
  if (input === "d") return { type: "delete" };
  if (key.downArrow || input === "j") return { type: "move", by: 1 };
  if (key.upArrow || input === "k") return { type: "move", by: -1 };
  if (key.pageDown) return { type: "page", direction: 1 };
  if (key.pageUp) return { type: "page", direction: -1 };
  if (key.end || input === "G") return { type: "move", by: Infinity };
  if (key.home || input === "g") return { type: "move", by: -Infinity };
  return undefined;
}
