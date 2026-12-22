import type { NoteSummary } from "../note.js";
import type { Hit } from "../fuzzy.js";

/**
 * Everything the browser shows that isn't derived from the window size. Kept
 * as plain data with a pure reducer, so each new key is one action here plus
 * one binding in keys.ts.
 */
export interface BrowserState {
  /** Most recently edited first, as the store lists them. */
  notes: readonly NoteSummary[];
  /** Finds the notes matching a query, best first. */
  find: Find;
  /** Index of the selected note in `notes` (0 when there are none). */
  selected: number;
  /** Index of the first list row on screen. Kept so the list doesn't jump when the selection moves inside it. */
  top: number;
  /** Lines the preview's body is scrolled down by (J/K). Back to 0 when another note is selected. */
  scroll: number;
  /**
   * The search, while there is one. `selected` and `top` then index into the
   * matches (see `shown`), not `notes`. `typing` is true while keys go to the
   * query; Enter keeps the filter and gives the keys back to the list.
   */
  search?: Search;
}

export type Find = (query: string) => readonly Hit[];

export interface Search {
  query: string;
  typing: boolean;
}

export type Action =
  | { type: "move"; by: number; rows: number }
  /** J/K: scroll the preview's body by lines, up to `max` (how far the body overflows). */
  | { type: "scroll"; by: number; max: number }
  /** `/`: start typing a query (keeping the current one, if any). */
  | { type: "search" }
  | { type: "query"; query: string }
  /** Enter: stop typing, keep the filter. */
  | { type: "search-done" }
  /** Esc: drop the search and show every note, keeping the selected note selected. */
  | { type: "search-clear"; rows: number }
  /**
   * The notes after a write. The note with id `select` is selected (a new
   * or edited note); without it, or when it's gone (a delete), the selection
   * stays at the same position, which is the next note. A search stays on,
   * unless the note to select doesn't match it.
   */
  | { type: "loaded"; notes: readonly NoteSummary[]; select?: string; rows: number };

export const initialState = (notes: readonly NoteSummary[], find: Find): BrowserState => ({ notes, find, selected: 0, top: 0, scroll: 0 });

/** What the list shows: every note, or the matches for the query (best first) with their matched letters. */
export function shown(state: BrowserState): { notes: readonly NoteSummary[]; hits?: readonly Hit[] } {
  const query = state.search?.query.trim();
  if (!query) return { notes: state.notes };
  const hits = matches(state, query);
  return { notes: hits.map((hit) => hit.note), hits };
}

/** The last search, kept so redrawing (or moving through) the same matches doesn't score every note again. */
let last: { notes: readonly NoteSummary[]; query: string; hits: readonly Hit[] } | undefined;
function matches({ notes, find }: BrowserState, query: string): readonly Hit[] {
  if (last?.notes !== notes || last.query !== query) last = { notes, query, hits: find(query) };
  return last.hits;
}

export function reduce(state: BrowserState, action: Action): BrowserState {
  switch (action.type) {
    case "move": {
      const count = shown(state).notes.length;
      const selected = clamp(state.selected + action.by, 0, count - 1);
      return { ...state, selected, top: scrollTop(state.top, selected, action.rows, count), scroll: selected === state.selected ? state.scroll : 0 };
    }
    case "scroll":
      return { ...state, scroll: clamp(Math.min(state.scroll, action.max) + action.by, 0, action.max) };
    case "search":
      return { ...state, search: { query: state.search?.query ?? "", typing: true } };
    case "query":
      // A new query puts the best match on top.
      return { ...state, search: { query: action.query, typing: true }, selected: 0, top: 0, scroll: 0 };
    case "search-done": {
      if (!state.search) return state;
      // Enter on an empty query just closes the field.
      if (!state.search.query.trim()) {
        const { search: _, ...rest } = state;
        return rest;
      }
      return { ...state, search: { ...state.search, typing: false } };
    }
    case "search-clear": {
      if (!state.search) return state;
      const current = shown(state).notes[state.selected];
      const selected = Math.max(0, current ? state.notes.findIndex((n) => n.id === current.id) : 0);
      const { search: _, ...rest } = state;
      return { ...rest, selected, top: scrollTop(state.top, selected, action.rows, state.notes.length), scroll: 0 };
    }
    case "loaded": {
      let next: BrowserState = { ...state, notes: action.notes };
      const find = (s: BrowserState) => shown(s).notes.findIndex((n) => n.id === action.select);
      if (action.select !== undefined && next.search && find(next) < 0) {
        const { search: _, ...rest } = next;
        next = rest;
      }
      const listed = shown(next).notes;
      const found = action.select === undefined ? -1 : find(next);
      const selected = found >= 0 ? found : clamp(state.selected, 0, listed.length - 1);
      return { ...next, selected, top: scrollTop(state.top, selected, action.rows, listed.length), scroll: 0 };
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
