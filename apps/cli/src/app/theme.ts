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
}
export interface Look {
  fg?: RGBA;
  attributes: number;
}

const { NONE, BOLD, DIM, UNDERLINE } = TextAttributes;

export function theme(color: boolean): Theme {
  const look = (attributes: number, hex?: string): Look => ({ attributes, ...(color && hex ? { fg: parseColor(hex) } : {}) });
  return {
    plain: look(NONE),
    dim: look(color ? DIM : NONE),
    focus: look(BOLD, "#5E9BFF"),
    strong: look(BOLD),
    match: look(UNDERLINE, "#5E9BFF"),
    done: look(NONE, "#4CC38A"),
    error: look(NONE, "#FF7369"),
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
