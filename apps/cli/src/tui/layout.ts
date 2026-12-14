/** Below this many columns of content, the list and the preview stack instead of sitting side by side. */
export const SPLIT_MIN_WIDTH = 72;
/** Columns between the list and the preview. */
const GAP = 3;

export interface Layout {
  kind: "split" | "stacked";
  /** Columns for the list (including the 2-column `› ` pointer) and for the preview. */
  listWidth: number;
  previewWidth: number;
  /** Rows for list entries and for the preview (title, metadata, blank, body). */
  listRows: number;
  previewRows: number;
}

/**
 * Where everything goes for a terminal `columns` × `rows`. The frame is: a
 * blank top line, the 2-column margin on both sides, the notes, one blank
 * line, then the footer. The footer is one line of key hints at rest but two
 * for a ✗ error (#19), so its second line is always kept free and the notes
 * never move when an error appears.
 */
export function layoutFor(columns: number, rows: number): Layout {
  const width = Math.max(10, columns - 4);
  const body = Math.max(2, rows - 4);
  if (width >= SPLIT_MIN_WIDTH) {
    const listWidth = Math.min(48, Math.max(24, Math.round(width * 0.4)));
    return { kind: "split", listWidth, previewWidth: width - listWidth - GAP, listRows: body, previewRows: body };
  }
  // Stacked: the list on top, a blank line, then the preview of the selected note.
  const listRows = Math.max(1, Math.floor((body - 1) / 2));
  return { kind: "stacked", listWidth: width, previewWidth: width, listRows, previewRows: Math.max(1, body - listRows - 1) };
}

export const LIST_PREVIEW_GAP = GAP;
