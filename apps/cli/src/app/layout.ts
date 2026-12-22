export const PANES = ["notebooks", "notes", "note"] as const;
export type Pane = (typeof PANES)[number];

/** Below this many columns only the focused pane is shown, as wide as the terminal. */
export const THREE_PANES_MIN = 76;
/** Between two panes: a space, the line, a space. */
export const GAP = 3;
/** The columns left empty at each side. */
export const MARGIN = 1;
/** Rows that aren't content: the pane names, the rule under them, the rule over the footer, and its two lines. */
const CHROME = 5;

export interface PaneBox {
  pane: Pane;
  width: number;
}

export interface Layout {
  columns: number;
  rows: number;
  /** The panes on screen, left to right. */
  panes: readonly PaneBox[];
  /** Columns between the margins. */
  width: number;
  /** Rows of content in every pane. */
  height: number;
}

/** Where everything goes in a terminal `columns` × `rows`. */
export function layoutFor(columns: number, rows: number, focus: Pane): Layout {
  const width = Math.max(1, columns - 2 * MARGIN);
  const height = Math.max(1, rows - CHROME);
  if (columns < THREE_PANES_MIN) return { columns, rows, panes: [{ pane: focus, width }], width, height };
  const notebooks = clamp(Math.round(width * 0.2), 16, 26);
  const notes = clamp(Math.round(width * 0.35), 27, 48);
  const note = width - notebooks - notes - 2 * GAP;
  return { columns, rows, panes: [{ pane: "notebooks", width: notebooks }, { pane: "notes", width: notes }, { pane: "note", width: note }], width, height };
}

/** The first row to show so `selected` is on screen, moving the window as little as possible. */
export function scrollTop(top: number, selected: number, rows: number, count: number): number {
  return clamp(clamp(top, selected - rows + 1, selected), 0, Math.max(0, count - rows));
}

export const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));
