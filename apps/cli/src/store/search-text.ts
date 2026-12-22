/**
 * The text side of search: what goes into the index, what a query means, and
 * which letters matched. Nothing here touches the database.
 */

/** Letters that Unicode doesn't take apart into a plain letter and an accent. */
const PLAIN: Record<string, string> = { ß: "ss", æ: "ae", œ: "oe", ø: "o", đ: "d", ð: "d", ł: "l", ħ: "h", ı: "i", ς: "σ" };

/** Latin, Greek and Cyrillic accents, Hebrew points and Arabic vowel marks: people search without them. */
const ACCENTS = /[\u0300-\u036f\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u064b-\u065f\u0670]/g;

/** Scripts written without spaces (and Korean, which joins endings to words), which are indexed in pairs of characters. */
const ALONE = String.raw`\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}`;
/** A letter that joins others into a word. */
const JOINS = new RegExp(String.raw`[[\p{L}\p{N}\p{M}]--[${ALONE}\u{10000}-\u{10FFFF}]]`, "v");
const LETTER = /[\p{L}\p{N}\p{M}]/u;
const IS_ALONE = new RegExp(`[${ALONE}]`, "v");
/** Emoji, arrows and currency signs: not letters, but worth finding. */
const SIGN = /[\p{S}\p{Extended_Pictographic}\p{Co}]/u;

const NOT_ASCII = /[^\x00-\x7f]+/g;
const SPACES = /[^a-z0-9\x80-\uffff]+/;

/** Letters taken apart, without accents. Only Korean syllables and Japanese voice marks are put together again, as people see them. */
const plain = (text: string) =>
  text.normalize("NFKD").replace(ACCENTS, "").toLowerCase().replace(/[\u1100-\u11ff\u3040-\u30ff\u3099\u309a]+/g, (part) => part.normalize("NFC")).replace(/[ßæœøđðłħıς]/g, (c) => PLAIN[c]!);

/** How one character that isn't ASCII is written in the index. */
const written = new Map<string, string>();
function write(char: string): string {
  let out = written.get(char);
  if (out === undefined) {
    const code = char.codePointAt(0)!;
    if (code < 0x80) out = char;
    else if (code >= 0xfe00 && code <= 0xfe0f) out = " ";
    // SQLite only knows the letters of its own Unicode version, so these are written as their number.
    else if (SIGN.test(char) || (code > 0xffff && LETTER.test(char))) out = ` \ue000${code.toString(16)} `;
    else if (IS_ALONE.test(char) && LETTER.test(char)) out = ` ${char} `;
    else out = LETTER.test(char) ? char : " ";
    written.set(char, out);
  }
  return out;
}

/**
 * Text as the index holds it: lower case, no accents, full-width letters made
 * normal, and emoji set apart. Scripts without spaces go in as pairs: 東京都 is
 * 東京, 京都 and 都, so each character begins one word. Single characters are in so
 * many notes that finding them side by side took 18 ms. If `a`
 * contains `b` when case is ignored, then the words of `b` are in `indexed(a)`
 * in the same order, the first perhaps as an ending and the last as a beginning.
 */
export function indexed(text: string): string {
  return text.toLowerCase().replace(NOT_ASCII, (run) => {
    let out = "";
    // The character before, when it's waiting for a second one to make a pair.
    let first = "";
    // SQLite stores half an emoji as U+FFFD. Taking a note out of the index needs the same words that went in.
    for (const char of plain(run.replace(/\p{Cs}/gu, "\ufffd"))) {
      const made = write(char);
      const paired = made.length === 3 && made[0] === " ";
      if (first) out += paired ? ` ${first}${char} ` : ` ${first} `;
      if (paired) first = char;
      else {
        out += made;
        first = "";
      }
    }
    if (first) out += ` ${first} `;
    return out;
  });
}

/** The words of an indexed text. */
export const wordsOf = (text: string): string[] => text.split(SPACES).filter(Boolean);

/** Whether an indexed word is an emoji or a pair, not a word people would lengthen. */
export const standsAlone = (word: string): boolean => word[0] === "\ue000" || IS_ALONE.test(word);

/** The words in `after` that may be new since `before`, both indexed. Only what changed between them is looked at. */
export function newWords(before: string, after: string): Set<string> {
  const most = Math.min(before.length, after.length);
  let start = 0;
  while (start < most && before.charCodeAt(start) === after.charCodeAt(start)) start++;
  let end = 0;
  while (end < most - start && before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)) end++;
  let to = after.length - end;
  while (start > 0 && !SPACES.test(after[start - 1]!)) start--;
  while (to < after.length && !SPACES.test(after[to]!)) to++;
  return new Set(wordsOf(after.slice(start, to)).filter((word) => !standsAlone(word)));
}

/** The words to look for, for text that may stop in the middle of a longer one. `open` is whether the last is only a beginning. */
export function openEnded(words: readonly string[]): { words: string[]; open: boolean } {
  const last = words.at(-1);
  if (last === undefined || last[0] === "\ue000") return { words: [...words], open: false };
  if (!standsAlone(last) || last.length > 1) return { words: [...words], open: !standsAlone(last) };
  // The last character of 東京 begins a pair with whatever is next, and 東京 already has it.
  const before = words.at(-2);
  return before?.length === 2 && before[1] === last && standsAlone(before) ? { words: words.slice(0, -1), open: false } : { words: [...words], open: true };
}

/** One thing to look for: words that must be side by side, the last perhaps unfinished. */
export interface Term {
  words: string[];
  unfinished: boolean;
}

/** More than anyone types; a pasted page would otherwise take long to look up. */
const MAX_QUERY = 400;
const MAX_TERMS = 16;

/**
 * What a typed query asks for. Spaces separate terms, and quotes keep words
 * together. Every term may be the beginning of a word, except a single letter
 * with more after it, as in "plan a trip". Never fails.
 */
export function parseQuery(query: string): Term[] {
  const terms = new Map<string, Term>();
  const typed = query.slice(0, MAX_QUERY);
  for (const { 0: whole, 1: quoted, 2: closing, 3: bare, index } of typed.matchAll(/["“”]([^"“”]*)(["“”]?)|([^\s"“”]+)/gu)) {
    const { words, open } = openEnded(wordsOf(indexed(quoted ?? bare ?? "")));
    const last = words.at(-1);
    if (last === undefined) continue;
    const unfinished = open && (standsAlone(last) || (!closing && (last.length > 1 || index + whole.length === typed.length)));
    terms.set(`${words.join(" ")}${unfinished ? "*" : ""}`, { words, unfinished });
    if (terms.size === MAX_TERMS) break;
  }
  return [...terms.values()];
}

/** The term for FTS5. Its words only have letters and digits, so nothing in it can be read as syntax. */
export const ftsTerm = ({ words, unfinished }: Term): string => `"${words.join(" ")}"${unfinished ? " *" : ""}`;

/** Whether an indexed text has the term, by the same rules as the index. */
export function hasTerm(text: string, { words, unfinished }: Term): boolean {
  return ` ${wordsOf(text).join(" ")} `.includes(` ${words.join(" ")}${unfinished ? "" : " "}`);
}

/** Start and end of matched text, as offsets into the string (end not included). */
export type Range = [start: number, end: number];

export interface Excerpt {
  /** One line from the note's text. */
  text: string;
  matches: Range[];
}

/** A term's words as they are in plain text, where emoji aren't numbers. */
interface Pattern {
  words: string[];
  /** The match must not begin, or end, inside a longer word. */
  start: boolean;
  end: boolean;
}

const pattern = ({ words, unfinished }: Term): Pattern => ({
  words: words.map((word, i) => {
    if (word[0] === "\ue000") return String.fromCodePoint(parseInt(word.slice(1), 16));
    // The next word begins with a pair's second character.
    return standsAlone(word) && i < words.length - 1 ? word[0]! : word;
  }),
  start: !standsAlone(words[0]!),
  end: !unfinished && !standsAlone(words.at(-1)!),
});

const joins = new Map<number, boolean>();
/** Whether the letter at `i` makes a word longer. */
function joinsAt(text: string, i: number): boolean {
  const code = text.charCodeAt(i);
  if (!(code >= 0x80)) return (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
  let yes = joins.get(code);
  if (yes === undefined) joins.set(code, (yes = JOINS.test(text[i]!)));
  return yes;
}

const leftOut = (text: string, i: number): boolean => (text.charCodeAt(i) < 0x80 ? !joinsAt(text, i) : write(text[i]!) === " ");

/** Where the pattern next matches plain text from `from` on. */
function next(text: string, { words, start, end }: Pattern, from: number): Range | undefined {
  search: for (let at = text.indexOf(words[0]!, from); at >= 0; at = text.indexOf(words[0]!, at + 1)) {
    if (start && at > 0 && joinsAt(text, at - 1)) continue;
    let to = at + words[0]!.length;
    for (let n = 1; n < words.length; n++) {
      const word = words[n]!;
      // Between two words there's only what the index leaves out.
      while (to < text.length && !text.startsWith(word, to) && leftOut(text, to)) to++;
      if (!text.startsWith(word, to)) continue search;
      to += word.length;
    }
    if (!end || !joinsAt(text, to)) return [at, to];
  }
  return undefined;
}

interface Found {
  term: number;
  range: Range;
}

/** Up to `most` places for each term, in order. */
function places(text: string, patterns: readonly Pattern[], most: number): Found[] {
  let plainText: string;
  let from: number[] | undefined;
  if (!/[^\x00-\x7f]/.test(text)) plainText = text.toLowerCase();
  else {
    // The plain text can be longer or shorter, so remember where each of its letters came from.
    from = [];
    plainText = "";
    let index = 0;
    for (const char of text) {
      const made = char < "\x80" ? char.toLowerCase() : folded(char);
      plainText += made;
      for (let i = 0; i < made.length; i++) from.push(index);
      index += char.length;
    }
    from.push(text.length);
  }
  const found: Found[] = [];
  patterns.forEach((one, term) => {
    let at = 0;
    for (let n = 0; n < most; n++) {
      const range = next(plainText, one, at);
      if (!range) break;
      at = range[1];
      found.push({ term, range: from ? [from[range[0]]!, from[range[1]]!] : range });
    }
  });
  return found.sort((a, b) => a.range[0] - b.range[0] || b.range[1] - a.range[1]);
}

const foldedChars = new Map<string, string>();
/** One character of plain text. */
function folded(char: string): string {
  let out = foldedChars.get(char);
  if (out === undefined) foldedChars.set(char, (out = char === "\ufe0f" ? "" : plain(char)));
  return out;
}

/** Ranges in order, with overlapping ones joined. */
function join(found: readonly Found[]): Range[] {
  const out: Range[] = [];
  for (const { range: [start, end] } of found) {
    const last = out.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/** About a line and a half on an 80-column screen. */
const EXCERPT = 120;
const LEAD = 30;
/** How much text is looked through at first. Most matches are near the start. */
const CHUNK = 1_024;
/** Chunks overlap by this, so a match on an edge is whole in one of them. */
const OVERLAP = 256;

/** Marks what matched the terms in a note. Build one for each query. */
export function marker(terms: readonly Term[]) {
  const patterns = terms.map(pattern);
  return {
    title: (title: string): Range[] => join(places(title, patterns, 20)),
    /** Every match in the text, up to `most` of each term. */
    text: (text: string, most: number): Range[] => join(places(text, patterns, most)),
    /** The part of the text with the most of the terms, or its start when none are in it. `elsewhere` has the terms the title or tags show already. */
    excerpt(body: string, elsewhere: (term: Term) => boolean): Excerpt {
      const enough = Math.max(1, terms.filter((term) => !elsewhere(term)).length);
      let start = 0;
      let best = 0;
      let size = CHUNK;
      for (let from = 0; from < body.length && best < enough; from += size - OVERLAP, size = Math.min(size * 2, 32_768)) {
        const found = places(body.slice(from, from + size), patterns, 20);
        found.forEach((first, i) => {
          const near = new Set<number>();
          for (let j = i; j < found.length && found[j]!.range[1] <= first.range[0] + EXCERPT - LEAD; j++) near.add(found[j]!.term);
          near.add(first.term);
          if (near.size > best) {
            best = near.size;
            start = from + first.range[0];
          }
        });
      }
      return cut(body, best > 0 ? start : 0, patterns);
    },
  };
}

function cut(body: string, match: number, patterns: readonly Pattern[]): Excerpt {
  // Whitespace is read as one space, so a match on another line is still near.
  const lead = body.slice(Math.max(0, match - 200), match).replace(/\s+/gu, " ").trimStart();
  let before = lead;
  if (lead.length > LEAD || match > 200) {
    const tail = lead.slice(-LEAD);
    const space = tail.indexOf(" ");
    before = space >= 0 ? tail.slice(space + 1) : wholeStart(tail);
  }
  const cutStart = match > 0 && before.length < body.slice(0, match).replace(/\s+/gu, " ").trimStart().length;
  const rest = body.slice(match, match + 1_000).replace(/\s+/gu, " ").trimEnd();
  const room = EXCERPT - before.length;
  let after = rest;
  const cutEnd = rest.length > room || body.slice(match + 1_000).trim() !== "";
  if (rest.length > room) {
    const head = rest.slice(0, room);
    const space = head.lastIndexOf(" ");
    after = space > room / 2 ? head.slice(0, space) : wholeEnd(head, rest);
  }
  const text = `${cutStart ? "…" : ""}${before}${after}${cutEnd ? "…" : ""}`;
  return { text, matches: join(places(text, patterns, 20)) };
}

/** Drops half a character, such as part of an emoji, from a cut edge. */
const wholeStart = (text: string) => text.replace(/^[\udc00-\udfff\p{M}\u200d\ufe0f]+/u, "");
function wholeEnd(head: string, rest: string): string {
  let end = 0;
  for (const { index, segment } of new Intl.Segmenter().segment(rest.slice(0, head.length + 40))) {
    if (index + segment.length > head.length) break;
    end = index + segment.length;
  }
  return end === 0 ? "" : head.slice(0, end);
}

/**
 * How far a typed word is from a word in a title: 0 when it's in it, more for
 * each slip, and undefined when it's another word. Letters left out are fine
 * (grcries), as are one wrong, missing, extra or swapped letter in four, or two in eight.
 */
export function distance(typed: string, word: string): number | undefined {
  if (typed.length >= 2 && word.includes(typed)) return 0;
  if (typed.length < 3 || typed[0] !== word[0]) return undefined;
  const allowed = typed.length >= 8 ? 2 : typed.length >= 4 ? 1 : 0;
  if (allowed > 0 && word.length >= typed.length - allowed) {
    const slips = edits(typed, word, typed.length >= 6);
    if (slips <= allowed) return slips;
  }
  if (typed.length * 2 < word.length) return undefined;
  let next = 0;
  for (let i = 0; i < word.length && next < typed.length; i++) if (word[i] === typed[next]) next++;
  return next === typed.length ? 3 : undefined;
}

/** Edits between two words, a swap of neighbours counting as one. With `start`, the best against any beginning of `word`. */
function edits(typed: string, word: string, start: boolean): number {
  const width = Math.min(word.length, typed.length + 3);
  if (!start && word.length > width) return Infinity;
  let older: number[] = [];
  let old = Array.from({ length: width + 1 }, (_, j) => j);
  for (let i = 1; i <= typed.length; i++) {
    const row = [i];
    for (let j = 1; j <= width; j++) {
      const same = typed[i - 1] === word[j - 1];
      let least = Math.min(old[j - 1]! + (same ? 0 : 1), old[j]! + 1, row[j - 1]! + 1);
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) least = Math.min(least, older[j - 2]! + 1);
      row.push(least);
    }
    older = old;
    old = row;
  }
  return start ? Math.min(...old) : old[width]!;
}
