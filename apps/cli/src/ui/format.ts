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
  /** Raw text, for things like stack traces that keep their own layout. Wait for it when there's a lot, so a slow reader doesn't fill the memory. */
  raw(text: string): void | Promise<void>;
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
    raw: (text) => (write(text) ? undefined : new Promise((resolve) => stream.once("drain", resolve))),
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
  // Splitting into graphemes is slow, and most text is plain ASCII, one column each.
  if (/^[\x20-\x7e]*$/.test(text)) return text.length;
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

/** How long ago, short, as the list shows it: `just now`, `5m`, `3h`, `2d`, `1w`, `3mo`, `1y`. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const seconds = (now - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(seconds)) return "";
  const minutes = seconds / 60;
  const hours = minutes / 60;
  const days = hours / 24;
  if (minutes < 1) return "just now";
  if (hours < 1) return `${Math.floor(minutes)}m`;
  if (days < 1) return `${Math.floor(hours)}h`;
  if (days < 7) return `${Math.floor(days)}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

/** One line of wrapped text, and where it starts in `Array.from(text)` (so search marks can be placed on it). */
export interface WrappedLine {
  text: string;
  start: number;
}

/**
 * Wraps text to `width` columns the way it's drawn: at newlines, then at the
 * last space that fits, cutting a word only when it's longer than a line.
 */
export function wrapLines(text: string, width: number): WrappedLine[] {
  const max = Math.max(1, width);
  const chars = Array.from(text);
  const out: WrappedLine[] = [];
  const push = (from: number, to: number) => out.push({ text: chars.slice(from, to).join(""), start: from });
  let lineStart = 0;
  for (;;) {
    let end = chars.indexOf("\n", lineStart);
    if (end < 0) end = chars.length;
    let start = lineStart;
    if (start === end) push(start, end);
    while (start < end) {
      let cols = 0;
      let j = start;
      let lastSpace = -1;
      while (j < end) {
        const w = graphemeWidth(chars[j]!);
        if (cols + w > max) break;
        if (chars[j] === " ") lastSpace = j;
        cols += w;
        j++;
      }
      if (j >= end) {
        push(start, end);
        break;
      }
      if (chars[j] === " ") {
        push(start, j);
        start = j + 1;
      } else if (lastSpace > start) {
        push(start, lastSpace);
        start = lastSpace + 1;
      } else {
        const cut = Math.max(j, start + 1);
        push(start, cut);
        start = cut;
      }
    }
    if (end >= chars.length) break;
    lineStart = end + 1;
  }
  return out;
}
