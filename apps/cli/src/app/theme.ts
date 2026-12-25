import { parseColor, type RGBA, StyledText, type TextChunk, TextAttributes } from "@opentui/core";
import type { Range } from "../store/search-text.js";

/** How each kind of text looks. Focus and selection also differ in shape, so NO_COLOR loses nothing. */
export interface Theme {
  plain: Look;
  /** Details, lines and hints. */
  dim: Look;
  /** What the keys act on. */
  focus: Look;
  strong: Look;
  match: Look;
  done: Look;
  error: Look;
  /** Selected text in the editor. */
  selection: { selectionBg: string; selectionFg: string };
}
export interface Look {
  fg?: RGBA;
  attributes: number;
}

const { NONE, BOLD, DIM, UNDERLINE } = TextAttributes;

/** Each at least 4.5:1 on its background: white for the light ones, black for the dark ones. */
const DARK = { accent: "#5E9BFF", done: "#4CC38A", error: "#FF7369" };
const LIGHT = { accent: "#1F5FD0", done: "#1B7F4F", error: "#C4322A" };

export function theme(color: boolean, light = false): Theme {
  const { accent, done, error } = light ? LIGHT : DARK;
  const look = (attributes: number, hex?: string): Look => ({ attributes, ...(color && hex ? { fg: parseColor(hex) } : {}) });
  return {
    plain: look(NONE),
    dim: look(color ? DIM : NONE),
    focus: look(BOLD, accent),
    strong: look(BOLD),
    match: look(UNDERLINE, accent),
    done: look(NONE, done),
    error: look(BOLD, error),
    // OpenTUI's own is black on the terminal's text colour, which is black on a light background. The grey stands out on both.
    selection: !color ? { selectionBg: "#6B6B6B", selectionFg: "#FFFFFF" } : { selectionBg: accent, selectionFg: light ? "#FFFFFF" : "#000000" },
  };
}

export const chunk = (text: string, look: Look): TextChunk => ({ __isChunk: true, text, ...look });
export const styled = (...chunks: TextChunk[]): StyledText => new StyledText(chunks);

/** `text` with the parts at `ranges` marked as matches: underlined, so colour isn't needed to see them. */
export function marked(text: string, ranges: readonly Range[] | undefined, look: Look, { match }: Theme): TextChunk[] {
  const chunks: TextChunk[] = [];
  let at = 0;
  for (const [start, end] of ranges ?? []) {
    if (start < at || end <= start || end > text.length) continue;
    if (start > at) chunks.push(chunk(text.slice(at, start), look));
    chunks.push(chunk(text.slice(start, end), { ...match, attributes: match.attributes | look.attributes }));
    at = end;
  }
  if (at < text.length || chunks.length === 0) chunks.push(chunk(text.slice(at), look));
  return chunks;
}

/** The part of `ranges` that's left once `text` was cut to `shown`, which then ends in "…". */
export function within(ranges: readonly Range[] | undefined, text: string, shown: string): Range[] {
  const last = shown.length - (shown === text ? 0 : 1);
  return (ranges ?? []).filter(([start]) => start < last).map(([start, end]) => [start, Math.min(end, last)]);
}
