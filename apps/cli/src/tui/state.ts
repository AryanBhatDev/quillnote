import type { Note } from "../note.js";

/**
 * Everything the browser shows that isn't derived from the window size. Kept
 * as plain data with a pure reducer, so each new key is one action here plus
 * one binding in keys.ts. (#18 adds a search query; #19 adds a mode for the
 * new-note box and the delete question, and footer feedback.)
 */
export interface BrowserState {
  /** Most recently edited first, as the store lists them. */
  notes: readonly Note[];
  /** Index of the selected note in `notes` (0 when there are none). */
  selected: number;
  /** Index of the first list row on screen. Kept so the list doesn't jump when the selection moves inside it. */
  top: number;
}

export type Action = { type: "move"; by: number; rows: number };

export const initialState = (notes: readonly Note[]): BrowserState => ({ notes, selected: 0, top: 0 });

export function reduce(state: BrowserState, action: Action): BrowserState {
  switch (action.type) {
    case "move": {
      const selected = clamp(state.selected + action.by, 0, state.notes.length - 1);
      return { ...state, selected, top: scrollTop(state.top, selected, action.rows, state.notes.length) };
    }
  }
}

/** The first row to draw so `selected` is on screen, moving the window as little as possible. */
export function scrollTop(top: number, selected: number, rows: number, count: number): number {
  const visible = Math.max(1, rows);
  let next = top;
  if (selected < next) next = selected;
  if (selected >= next + visible) next = selected - visible + 1;
  return clamp(next, 0, count - visible);
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), n));
