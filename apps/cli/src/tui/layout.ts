/** Below this many columns of content, the list and the preview stack instead of sitting side by side. */
export const SPLIT_MIN_WIDTH = 72;
/**
 * Columns between the list and the preview: a space, the `│` divider, then two
 * spaces (the hero scene's vertical line).
 */
export const DIVIDER = 4;
/** Rows that aren't notes: the header, the rule under it, the rule over the footer, and the footer's two lines. */
const CHROME = 5;

export interface Layout {
  kind: "split" | "stacked";
  /** Columns inside the 2-column margins: the header, the rules and the footer span this. */
  width: number;
  /** Columns for the list (including the 2-column `› ` pointer) and for the preview. */
  listWidth: number;
  previewWidth: number;
  /** Rows between the two rules. */
  bodyRows: number;
  /** Rows for list entries, and the most the preview (title, metadata, blank, body) can have. */
  listRows: number;
  previewRows: number;
}

/**
 * Where everything goes for a terminal `columns` × `rows`. The frame follows
 * the hero scene: the notes folder on top with a rule under it, the list and
 * the preview split by a vertical line, a rule, then the footer. The footer is
 * one line of key hints at rest but two for a ✗ error (#19), so its second
 * line is always kept free and the notes never move when an error appears.
 */
export function layoutFor(columns: number, rows: number): Layout {
  const width = Math.max(10, columns - 4);
  const bodyRows = Math.max(3, rows - CHROME);
  if (width >= SPLIT_MIN_WIDTH) {
    const listWidth = Math.min(48, Math.max(24, Math.round(width * 0.4)));
    return { kind: "split", width, listWidth, previewWidth: width - listWidth - DIVIDER, bodyRows, listRows: bodyRows, previewRows: bodyRows };
  }
  // Stacked: the list on top, a rule, then the preview of the selected note.
  const listRows = Math.max(1, Math.floor((bodyRows - 1) / 2));
  return { kind: "stacked", width, listWidth: width, previewWidth: width, bodyRows, listRows, previewRows: Math.max(1, bodyRows - listRows - 1) };
}
