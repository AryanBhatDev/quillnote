import type { Note, NoteSummary } from "../note.js";

/**
 * Approximate (fzf-style) matching for the TUI's search. The letters of a
 * term must appear in order, not necessarily side by side; the best-scoring
 * placement wins. Runs of letters and letters at the start of a word score
 * higher, gaps cost a little. Case never matters.
 *
 * Positions are code-point indexes (`Array.from(text)`), so emoji are never
 * split when the matched letters are drawn.
 */

export interface FieldMatch {
  score: number;
  /** Matched code-point indexes, ascending. */
  positions: number[];
}

/** A note that matched, with the matched letters of each field. */
export interface Hit {
  note: NoteSummary;
  score: number;
  title: number[];
  body: number[];
  /** Per tag, in `note.tags` order. */
  tags: number[][];
}

const MATCH = 16;
/** A letter at the start of a word (after a space, punctuation or the text's start). */
const BOUNDARY = 8;
/** A capital after a lower-case letter, or a digit after a non-digit. */
const CAMEL = 7;
/** Every letter in a run earns at least this, so contiguous beats scattered. */
const CONSECUTIVE = 4;
/** The first letter's bonus counts double: where a match starts matters most. */
const FIRST = 2;
const GAP_START = 3;
const GAP_EXTEND = 1;
/** Title matches win ties against the same match in the body or tags. */
const TITLE_BONUS = 1;

type Kind = "space" | "lower" | "upper" | "digit" | "other";
const kindOf = (ch: string): Kind =>
  /\s/u.test(ch) ? "space"
  : /\p{Ll}/u.test(ch) ? "lower"
  : /\p{Lu}|\p{Lt}/u.test(ch) ? "upper"
  : /\p{N}/u.test(ch) ? "digit"
  : /[\p{L}\p{M}]/u.test(ch) ? "lower"
  : "other";

function bonusAt(chars: readonly string[], j: number): number {
  const cur = kindOf(chars[j] ?? "");
  if (cur === "space" || cur === "other") return 0;
  if (j === 0) return BOUNDARY;
  const prev = kindOf(chars[j - 1] ?? "");
  if (prev === "space" || prev === "other") return BOUNDARY;
  if (prev === "lower" && cur === "upper") return CAMEL;
  if (prev !== "digit" && cur === "digit") return CAMEL;
  return 0;
}

const NONE = -Infinity;

/** The best placement of `term`'s letters in `text`, or undefined when they don't all appear in order. */
export function matchField(term: string, text: string): FieldMatch | undefined {
  const query = Array.from(term.toLowerCase());
  const chars = Array.from(text);
  const lower = chars.map((ch) => ch.toLowerCase());
  const m = query.length;
  const n = chars.length;
  if (m === 0) return { score: 0, positions: [] };
  if (m > n) return undefined;

  // Quick reject: the letters must appear in order at all.
  for (let i = 0, j = 0; i < m; j++) {
    if (j >= n) return undefined;
    if (lower[j] === query[i]) i++;
  }

  const bonus = chars.map((_, j) => bonusAt(chars, j));
  // score[i][j]: best score with query[i] matched at text[j]; run[i][j]: the bonus the current run carries;
  // from[i][j]: where query[i - 1] was matched.
  const score: Float64Array[] = [];
  const run: Float64Array[] = [];
  const from: Int32Array[] = [];
  for (let i = 0; i < m; i++) {
    const s = new Float64Array(n).fill(NONE);
    const r = new Float64Array(n);
    const f = new Int32Array(n).fill(-1);
    const prev = score[i - 1];
    const prevRun = run[i - 1];
    // Best of prev[k] - gap penalty over k ≤ j - 2, carried along as j grows.
    let gapBest = NONE;
    let gapFrom = -1;
    for (let j = i; j < n; j++) {
      if (prev && j >= 2) {
        const opened = (prev[j - 2] ?? NONE) - GAP_START;
        const extended = gapBest - GAP_EXTEND;
        if (opened >= extended) {
          gapBest = opened;
          gapFrom = j - 2;
        } else gapBest = extended;
      }
      if (lower[j] !== query[i]) continue;
      const b = bonus[j] ?? 0;
      if (!prev) {
        s[j] = MATCH + b * FIRST;
        r[j] = b;
        continue;
      }
      const before = prev[j - 1] ?? NONE;
      if (before > NONE) {
        const carried = Math.max(b, prevRun?.[j - 1] ?? 0, CONSECUTIVE);
        s[j] = before + MATCH + carried;
        r[j] = carried;
        f[j] = j - 1;
      }
      if (gapBest > NONE && gapBest + MATCH + b > s[j]!) {
        s[j] = gapBest + MATCH + b;
        r[j] = b;
        f[j] = gapFrom;
      }
    }
    score.push(s);
    run.push(r);
    from.push(f);
  }

  const last = score[m - 1]!;
  let end = -1;
  for (let j = 0; j < n; j++) if (last[j]! > NONE && (end < 0 || last[j]! > last[end]!)) end = j;
  if (end < 0) return undefined;

  const positions: number[] = [];
  for (let i = m - 1, j = end; i >= 0; j = from[i]![j]!, i--) positions.unshift(j);
  return { score: last[end]!, positions };
}

/** Space-separated terms must each match somewhere in the note (title, body or a tag). */
export function matchNote(note: Note, query: string): Hit | undefined {
  const terms = query.trim().split(/\s+/u).filter(Boolean);
  const { body: _, ...summary } = note;
  const hit: Hit = { note: summary, score: 0, title: [], body: [], tags: note.tags.map(() => []) };
  for (const term of terms) {
    const title = matchField(term, note.title);
    const body = matchField(term, note.body);
    const tags = note.tags.map((tag) => matchField(term, tag));
    const candidates: Array<[number, number[]]> = [
      [title ? title.score + TITLE_BONUS : NONE, hit.title],
      [body?.score ?? NONE, hit.body],
      ...tags.map((tag, i): [number, number[]] => [tag?.score ?? NONE, hit.tags[i]!]),
    ];
    const fields = [title, body, ...tags];
    let best = 0;
    for (let i = 1; i < candidates.length; i++) if (candidates[i]![0] > candidates[best]![0]) best = i;
    const [score, into] = candidates[best]!;
    if (score === NONE) return undefined;
    hit.score += score;
    // Only the field the term matched best is highlighted, so scattered letters elsewhere don't add noise.
    for (const position of fields[best]!.positions) if (!into.includes(position)) into.push(position);
    into.sort((a, b) => a - b);
  }
  return hit;
}

/** Notes matching `query`, best first, reading one note at a time; equal scores fall back to the most recently edited. */
export function search(notes: Iterable<Note>, query: string): Hit[] {
  const hits: Hit[] = [];
  for (const note of notes) {
    const hit = matchNote(note, query);
    if (hit) hits.push(hit);
  }
  return hits.sort((a, b) => b.score - a.score || b.note.updatedAt.localeCompare(a.note.updatedAt));
}
