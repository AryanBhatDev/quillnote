import type { Key } from "ink";

/** What a key asks the browser to do. */
export type Command =
  /** Move the selection by rows; ±Infinity goes to the first or last note. */
  | { type: "move"; by: number }
  /** Scroll the preview's body by lines (a long note). */
  | { type: "scroll"; by: number }
  /** Copy the selected note's text to the clipboard. */
  | { type: "copy" }
  /** Move by one list height (it depends on the window, so the browser resolves it). */
  | { type: "page"; direction: 1 | -1 }
  | { type: "quit" }
  /** Start (or go back to) typing a search query. */
  | { type: "search" }
  /** Stop typing and keep the filter. */
  | { type: "search-done" }
  /** Drop the search and show every note. */
  | { type: "search-clear" }
  /** #19: write a note in the TUI, open the selected one in the editor, delete it. */
  | { type: "new" }
  | { type: "edit" }
  | { type: "delete" };

/** The footer: every action, always visible. */
export const FOOTER_KEYS = [
  ["n", "new"],
  ["e", "edit"],
  ["d", "delete"],
  ["y", "copy"],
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
  if (input === "y") return { type: "copy" };
  if (input === "J" || (key.shift && key.downArrow)) return { type: "scroll", by: 1 };
  if (input === "K" || (key.shift && key.upArrow)) return { type: "scroll", by: -1 };
  if (key.downArrow || input === "j") return { type: "move", by: 1 };
  if (key.upArrow || input === "k") return { type: "move", by: -1 };
  if (key.pageDown) return { type: "page", direction: 1 };
  if (key.pageUp) return { type: "page", direction: -1 };
  if (key.end || input === "G") return { type: "move", by: Infinity };
  if (key.home || input === "g") return { type: "move", by: -Infinity };
  if (input === "/") return { type: "search" };
  if (key.escape) return { type: "search-clear" };
  return undefined;
}

/** While typing a search query, letters go to the query; only these keys mean something else. */
export const SEARCH_KEYS = [
  ["↑↓", "move"],
  ["enter", "done"],
  ["esc", "clear"],
] as const;

/** Maps a key press while typing a search query to a command; text keys return undefined (the field takes them). */
export function searchCommandFor(input: string, key: Key): Command | undefined {
  if (key.ctrl && input === "c") return { type: "quit" };
  if (key.escape) return { type: "search-clear" };
  if (key.downArrow) return { type: "move", by: 1 };
  if (key.upArrow) return { type: "move", by: -1 };
  if (key.pageDown) return { type: "page", direction: 1 };
  if (key.pageUp) return { type: "page", direction: -1 };
  return undefined;
}
