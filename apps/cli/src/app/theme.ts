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
