import { parseColor, type RGBA, StyledText, type TextChunk, TextAttributes } from "@opentui/core";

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

/** `text` with the letters at `positions` (code points) marked as matches. */
export function marked(text: string, positions: readonly number[] | undefined, look: Look, { match }: Theme): TextChunk[] {
  if (!positions?.length) return [chunk(text, look)];
  const chars = Array.from(text);
  const at = new Set(positions);
  const chunks: TextChunk[] = [];
  let from = 0;
  for (let i = 1; i <= chars.length; i++) {
    if (i < chars.length && at.has(i) === at.has(from)) continue;
    chunks.push(chunk(chars.slice(from, i).join(""), at.has(from) ? { ...match, attributes: match.attributes | look.attributes } : look));
    from = i;
  }
  return chunks;
}
