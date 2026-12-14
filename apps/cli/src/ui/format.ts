import type { Writable } from "node:stream";

/** The one left margin every line of output starts with. */
export const MARGIN = "  ";
/** Titles in a list are cut to this many columns with `…`, so one long paste can't wreck it. */
export const MAX_TITLE = 50;
export const SYMBOL = { success: "✓", failure: "✗" } as const;

/** The accent (#5E9BFF) marks only focus, selection and live state. */
const ACCENT = "\u001b[38;2;94;155;255m";
const DIM = "\u001b[2m";
const BOLD = "\u001b[1m";
const SUCCESS = "\u001b[38;2;76;195;138m";
const DANGER = "\u001b[38;2;255;115;105m";
const RESET = "\u001b[0m";

export interface Style {
  accent(text: string): string;
  dim(text: string): string;
  /** Only for help headings and the selected row's title. */
  bold(text: string): string;
  success(text: string): string;
  danger(text: string): string;
}

const paint =
  (code: string) =>
  (text: string): string =>
    `${code}${text}${RESET}`;
const plain = (text: string): string => text;

export function style(color: boolean): Style {
  return color
    ? { accent: paint(ACCENT), dim: paint(DIM), bold: paint(BOLD), success: paint(SUCCESS), danger: paint(DANGER) }
    : { accent: plain, dim: plain, bold: plain, success: plain, danger: plain };
}

/** Colour only on a terminal, and never when NO_COLOR is set to a non-empty value. */
export function useColor(env: Record<string, string | undefined>, isTTY: boolean): boolean {
  return isTTY && !env.NO_COLOR;
}

export interface Output {
  readonly style: Style;
  /** One line at the margin. An empty call prints the blank line between groups. */
  line(text?: string): void;
  /** `✓ text`: an outcome that worked. */
  success(text: string): void;
  /**
   * `✗ message` then the hint aligned under the message text: every error is two
   * lines. `details` (rare) are listed under the hint at the same indent.
   */
  failure(message: string, hint: string, details?: readonly string[]): void;
  /** Raw text, for things like stack traces that keep their own layout. */
  raw(text: string): void;
}

export function output(stream: Writable, color: boolean): Output {
  const s = style(color);
  const write = (text: string) => stream.write(text);
  return {
    style: s,
    line: (text = "") => write(text === "" ? "\n" : `${MARGIN}${text}\n`),
    success: (text) => write(`${MARGIN}${s.success(SYMBOL.success)} ${text}\n`),
    failure: (message, hint, details = []) =>
      write(
        `${MARGIN}${s.danger(SYMBOL.failure)} ${message}\n${MARGIN}  ${s.dim(hint)}\n` +
          details.map((detail) => `${MARGIN}  ${detail}\n`).join(""),
      ),
    raw: write,
  };
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const WIDE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/u;
const ZERO = /^[\p{Mn}\p{Me}\p{Cf}]+$/u;

function graphemeWidth(grapheme: string): number {
  if (ZERO.test(grapheme)) return 0;
  return WIDE.test(grapheme) ? 2 : 1;
}

/** Columns the text takes in a terminal (emoji and CJK are two wide). */
export function displayWidth(text: string): number {
  let width = 0;
  for (const { segment } of segmenter.segment(text)) width += graphemeWidth(segment);
  return width;
}

/** Cuts text to at most `max` columns, ending in `…` when it was cut. Never splits a grapheme. */
export function truncate(text: string, max: number): string {
  if (displayWidth(text) <= max) return text;
  let out = "";
  let width = 0;
  for (const { segment } of segmenter.segment(text)) {
    const w = graphemeWidth(segment);
    if (width + w > max - 1) break;
    out += segment;
    width += w;
  }
  return `${out}…`;
}

/** Pads text with spaces to `width` columns. */
export function padEnd(text: string, width: number): string {
  return text + " ".repeat(Math.max(0, width - displayWidth(text)));
}

/** Aligned two-column rows: the left column is padded to its widest entry. */
export function columns(rows: ReadonlyArray<readonly [string, string]>, gap = 2): string[] {
  const width = Math.max(0, ...rows.map(([left]) => displayWidth(left)));
  return rows.map(([left, right]) => `${padEnd(left, width + gap)}${right}`.trimEnd());
}

/** Local `YYYY-MM-DD HH:mm` of an ISO-8601 timestamp. */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
