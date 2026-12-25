import type { ListedNote } from "../note.js";
import { type Db, failureOf, type Value } from "./driver.js";
import { SEARCH_MADE_BY, searchNames, searchTables } from "./schema.js";
import { distance, type Excerpt, ftsTerm, hasTerm, indexed, marker, newWords, openEnded, parseQuery, type Range, standsAlone, type Term, wordsOf } from "./search-text.js";

/**
 * The search index: keeping it in step with the notes, making it again, and
 * looking things up in it. Everything here can be made from the notes, so no
 * failure here is ever a reason not to save or show one.
 */

/** A note that was found, with what to highlight. */
export interface Hit {
  note: ListedNote;
  /** `text` has the words that were typed; `near` only has a title that's spelled almost like them. */
  match: "text" | "near";
  /** What matched in the title. */
  title: Range[];
  /** Those of the note's tags that matched. */
  tags: string[];
  /** The part of the text that matched, or its start. */
  excerpt: Excerpt;
}

/** The index is damaged and couldn't be made again. */
export class NoIndex extends Error {}

/** Ranking reads every match, so with more than this many the newest come first instead. */
const RANKED = 500;

interface State {
  generation: number;
  made_by: string;
}
const stateOf = (db: Db): State => db.get<State>("SELECT generation, made_by FROM search_state")!;
/** Instead of the other version that made the index, once this one has saved without it. */
const OUTDATED = "outdated";
const inUse = (state: State) => state.made_by === SEARCH_MADE_BY;

/** A note's title and text, as they are in the notes. */
export interface Text {
  title: string;
  body: string;
}

/**
 * Changes what the index has for a note. `before` must be exactly what was saved;
 * leave out either one for a new or a deleted note. When adding many notes in one
 * transaction, pass the same `known` each time, so common words are only added once.
 */
export function reindex(db: Db, seq: number, before: Text | undefined, after: Text | undefined, known = new Set<string>()): void {
  const state = stateOf(db);
  // An index that has to be made again would only fail, or get worse.
  if (!inUse(state)) {
    // Another version of quill made it, and could use it again without knowing what changed here.
    if (state.made_by !== "" && state.made_by !== OUTDATED) db.run("UPDATE search_state SET made_by = ?", OUTDATED);
    return;
  }
  if (before && after && before.title === after.title && before.body === after.body) return;
  const { search, words } = searchNames(state.generation);
  const old = before && { title: indexed(before.title), body: indexed(before.body) };
  const now = after && { title: indexed(after.title), body: indexed(after.body) };
  if (old) db.run(`INSERT INTO ${search} (${search}, rowid, title, body) VALUES ('delete', ?, ?, ?)`, seq, old.title, old.body);
  if (!now) return;
  db.run(`INSERT INTO ${search} (rowid, title, body) VALUES (?, ?, ?)`, seq, now.title, now.body);
  for (const word of [...newWords(old?.title ?? "", now.title), ...newWords(old?.body ?? "", now.body)]) {
    if (known.has(word)) continue;
    known.add(word);
    db.run(`INSERT INTO ${words} (word) VALUES (?) ON CONFLICT DO NOTHING`, word);
  }
}

export const needsRebuild = (db: Db): boolean => !inUse(stateOf(db));

/** Whether a program found it damaged, and it hasn't been made again yet. */
export const knownDamaged = (db: Db): boolean => stateOf(db).made_by === "";

/** Changes each time the index is made again. */
export const generationOf = (db: Db): number => stateOf(db).generation;

/** The index is damaged: from now on saves leave it alone, until it's made again. Call it in a transaction. */
export const setAside = (db: Db) => db.run("UPDATE search_state SET made_by = ''");

/** Makes the index again from the notes, reading one at a time. Call it in a transaction. */
export function rebuild(db: Db): void {
  const { generation } = stateOf(db);
  const next = generation + 1;
  db.exec(searchTables(next));
  db.run("UPDATE search_state SET generation = ?, made_by = ?", next, SEARCH_MADE_BY);
  const known = new Set<string>();
  for (const row of db.each<Text & { seq: number }>("SELECT seq, title, body FROM notes JOIN bodies ON note_seq = seq")) {
    reindex(db, row.seq, undefined, row, known);
  }
}

/** Removes the tables of earlier indexes. A damaged one may not allow it; then it only takes up room. */
export function dropOld(db: Db): void {
  const { search, words } = searchNames(stateOf(db).generation);
  const old = db.all<{ name: string }>(
    "SELECT name FROM sqlite_schema WHERE type = 'table' AND (name = 'words' OR name GLOB 'words_[0-9]*' OR sql LIKE 'CREATE VIRTUAL TABLE search%') AND name NOT IN (?, ?)",
    search, words,
  );
  for (const { name } of old) {
    db.exec("SAVEPOINT old_index");
    try {
      db.exec(`DROP TABLE ${name}`);
    } catch (error) {
      if (failureOf(error) === undefined) throw error;
      db.exec("ROLLBACK TO old_index");
    }
    db.exec("RELEASE old_index");
  }
}

const RECENT = "ORDER BY notes.updated_at DESC, notes.seq";
const matching = (search: string) => `notes.seq IN (SELECT rowid FROM ${search} WHERE ${search} MATCH ?)`;
const TAGGED = "notes.seq IN (SELECT note_seq FROM note_tags WHERE tag_seq IN (SELECT value FROM json_each(?)))";

/** The words in titles, kept between searches: only near spellings need them. */
export interface Titles {
  /** Notes with the word, by their place in `notes`. */
  words: Map<string, number[]>;
  /** Newest first. */
  notes: Array<{ seq: number; title: string }>;
}

/** Most of the scripts that are indexed in pairs. */
const NO_SPACES = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g;

export function readTitles(db: Db, trashed = false): Titles {
  const notes = db.all<{ seq: number; title: string }>(`SELECT seq, title FROM notes WHERE ${keptIn(trashed)} ${RECENT}`);
  const words = new Map<string, number[]>();
  notes.forEach(({ title }, place) => {
    // Near spellings only exist in scripts with spaces, and preparing the others took most of the time.
    for (const word of wordsOf(indexed(title.replace(NO_SPACES, " ")))) {
      if (standsAlone(word)) continue;
      const places = words.get(word);
      if (!places) words.set(word, [place]);
      else if (places.at(-1) !== place) places.push(place);
    }
  });
  return { words, notes };
}

/** Written out in each query, because the index of notes by time is only for those not in Trash. */
const keptIn = (trashed: boolean) => `trashed_at IS ${trashed ? "NOT NULL" : "NULL"}`;

export interface Found {
  seq: number;
  match: Hit["match"];
  /** For `near`: the title's words to highlight. */
  words?: string[];
}

/**
 * The best `limit` notes for a query, in this order:
 * 1. the title is exactly what was typed;
 * 2. the title has every term, newest first;
 * 3. every term is in the note, at least one of them as a tag, newest first;
 * 4. every term is in the title or text, best first, or newest first when there are many;
 * 5. the title is spelled almost like it, closest first.
 * With `within`, a condition on `notes`, only the notes it leaves. Notes in Trash are found only with `trashed`, and `titles` must be theirs.
 */
export function lookUp(db: Db, query: string, limit: number, titles: () => Titles, within?: { sql: string; values: readonly Value[]; trashed: boolean }): Found[] {
  const terms = parseQuery(query);
  const found = new Map<number, Found>();
  const add = (rows: Array<{ seq: number }>, match: Hit["match"] = "text") => {
    for (const { seq } of rows) if (found.size < limit && !found.has(seq)) found.set(seq, { seq, match });
  };
  const typed = query.trim();
  if (typed === "") return [];
  const inside = within ? `AND ${within.sql}` : "";
  const place = within?.values ?? [];
  const kept = keptIn(within?.trashed ?? false);
  const select = (where: string, ...values: Value[]) =>
    db.all<{ seq: number }>(`SELECT seq FROM notes WHERE ${kept} AND ${where} ${inside} ${RECENT} LIMIT ?`, ...values, ...place, limit);

  add(select("title = ? COLLATE NOCASE", typed));
  if (terms.length === 0) {
    // Only punctuation, which the index leaves out. Titles are few enough to look through.
    add(select("instr(title, ?)", typed));
    return [...found.values()];
  }

  const { search } = searchNames(stateOf(db).generation);
  const all = terms.map(ftsTerm).join(" AND ");
  add(select(matching(search), `{title} : (${all})`));

  if (found.size < limit) {
    const tags = tagsWith(db, terms);
    const tagged = terms.map((_, i) => tags[i]!.length > 0);
    if (tagged.includes(true)) {
      const each = terms.map((term, i) => (tagged[i] ? [`(${matching(search)} OR ${TAGGED})`, ftsTerm(term), JSON.stringify(tags[i])] : [matching(search), ftsTerm(term)]));
      const any = JSON.stringify([...new Set(tags.flat())]);
      add(select(`${each.map(([sql]) => sql).join(" AND ")} AND ${TAGGED}`, ...each.flatMap(([, ...values]) => values), any));
    }
  }
  if (found.size < limit) {
    // Up to `found.size` of these are already there.
    const most = Math.max(RANKED, limit + found.size);
    const newest = db.all<{ seq: number }>(`SELECT seq FROM notes WHERE ${kept} AND ${matching(search)} ${inside} ${RECENT} LIMIT ?`, all, ...place, most);
    add(newest.length < 2 || newest.length >= RANKED
      ? newest
      : db.all<{ seq: number }>(
          `SELECT notes.seq FROM ${search} CROSS JOIN notes ON notes.seq = ${search}.rowid WHERE ${search} MATCH ? AND ${kept} ${inside}
           ORDER BY bm25(${search}, 5, 1), notes.updated_at DESC, notes.seq LIMIT ?`, all, ...place, limit + found.size));
  }
  if (found.size < limit) {
    const seqs = within && new Set(db.all<{ seq: number }>(`SELECT seq FROM notes WHERE ${within.sql}`, ...within.values).map(({ seq }) => seq));
    addNear(terms, titles(), found, limit, seqs);
  }
  return [...found.values()];
}

/** For each term, the tags that have it. */
function tagsWith(db: Db, terms: readonly Term[]): number[][] {
  const tags = db.all<{ seq: number; path: string }>("SELECT seq, path FROM tags").map(({ seq, path }) => ({ seq, text: indexed(path) }));
  return terms.map((term) => tags.filter(({ text }) => hasTerm(text, term)).map(({ seq }) => seq));
}

/** Adds the notes whose titles have a word close to every term. */
function addNear(terms: readonly Term[], titles: Titles, found: Map<number, Found>, limit: number, only: ReadonlySet<number> | undefined): void {
  let near: Map<number, { slips: number; words: string[] }> | undefined;
  const all = new Set(terms.flatMap((term) => term.words));
  // A single character is either there or not; there's nothing near it.
  if ([...all].some(standsAlone)) return;
  for (const typed of all) {
    const here = new Map<number, { slips: number; words: string[] }>();
    for (const [word, places] of titles.words) {
      const slips = distance(typed, word);
      if (slips === undefined) continue;
      for (const place of places) {
        const before = near ? near.get(place) : { slips: 0, words: [] };
        if (!before) continue;
        const total = before.slips + slips;
        if (total < (here.get(place)?.slips ?? Infinity)) here.set(place, { slips: total, words: [...before.words, word] });
      }
    }
    near = here;
    if (near.size === 0) return;
  }
  const best = [...(near ?? [])].sort(([a, x], [b, y]) => x.slips - y.slips || a - b);
  for (const [place, { words }] of best) {
    if (found.size >= limit) return;
    const { seq } = titles.notes[place]!;
    if (!found.has(seq) && (!only || only.has(seq))) found.set(seq, { seq, match: "near", words });
  }
}

/** Marks what matched. Only now is a note's text read, one note at a time. */
export function highlighter(query: string) {
  const terms = parseQuery(query);
  const mark = marker(terms);
  return (note: ListedNote, body: string, { match, words }: Found): Hit => {
    const shown = [note.title, ...note.tags].map(indexed);
    return {
      note,
      match,
      title: match === "near" ? marker(words!.map((word) => ({ words: [word], unfinished: false }))).title(note.title) : mark.title(note.title),
      tags: note.tags.filter((tag) => terms.some((term) => hasTerm(indexed(tag), term))),
      excerpt: mark.excerpt(body, (term) => match === "near" || shown.some((text) => hasTerm(text, term))),
    };
  };
}

/** With more words than this to look for, reading every note is as fast. */
const MOST_WORDS = 200;

/** Japanese voice marks, and the consonants that can end a Korean syllable. */
const JOINING = [0x3099, 0x309a, ...Array.from({ length: 27 }, (_, i) => 0x11a8 + i)].map((code) => String.fromCharCode(code));

/**
 * Notes that may contain `text` anywhere, even inside a word: every one that
 * does, and perhaps some that don't. Undefined when the index can't narrow it
 * down, as with punctuation, or letters that are in most words.
 */
export function mayContain(db: Db, text: string): number[] | undefined {
  // Loose parts of Korean syllables and Japanese voice marks, which the index has joined to their letter, and half an emoji.
  if (/[\u1100-\u11ff\u3099\u309a\uff9e\uff9f\p{Cs}]/u.test(text)) return undefined;
  const { search, words } = searchNames(stateOf(db).generation);
  const { words: parts, open } = openEnded(wordsOf(indexed(text)));
  const wordsWith = (part: string) => db.all<{ word: string }>(`SELECT word FROM ${words} WHERE instr(word, ?)`, part).map(({ word }) => word);
  const anyOf = (list: readonly string[]) => `(${list.map((word) => `"${word}"`).join(" OR ")})`;

  const needed: string[] = [];
  const first = parts[0];
  if (first === undefined) return undefined;
  if (parts.length === 1 && !standsAlone(first)) {
    const list = wordsWith(first);
    if (list.length === 0) return [...tagsHaving(db, text)];
    if (list.length > MOST_WORDS) return undefined;
    needed.push(anyOf(list));
  } else {
    // The text can start in the middle of its first word, and stop in the middle of its last.
    if (!standsAlone(first) && first.length > 1) {
      const list = wordsWith(first).filter((word) => word.endsWith(first));
      if (list.length === 0) return [...tagsHaving(db, text)];
      if (list.length <= MOST_WORDS) needed.push(anyOf(list));
    }
    const last = parts.at(-1)!;
    const alone = standsAlone(last);
    // One letter begins so many words that looking them up costs more than it saves.
    const rest = parts.slice(standsAlone(first) ? 0 : 1, alone || last.length > 1 ? undefined : -1);
    const ending = open && (alone || last.length > 1) ? " *" : "";
    if (rest.length > 0) {
      const phrase = rest.join(" ");
      // か is also in が when that was typed as two characters, and the index has it as one. The same goes for 하 and 한.
      const joined = alone ? JOINING.map((mark) => (phrase + mark).normalize("NFC")).filter((other) => other.length === phrase.length) : [];
      needed.push(`(${[phrase, ...joined].map((one) => `"${one}"${ending}`).join(" OR ")})`);
    }
    if (needed.length === 0) return undefined;
  }
  const seqs = tagsHaving(db, text);
  for (const { rowid } of db.all<{ rowid: number }>(`SELECT rowid FROM ${search} WHERE ${search} MATCH ?`, needed.join(" AND "))) seqs.add(rowid);
  return [...seqs];
}

/** Notes with a tag that contains the text. */
function tagsHaving(db: Db, text: string): Set<number> {
  const tags = db.all<{ seq: number; path: string }>("SELECT seq, path FROM tags").filter(({ path }) => path.toLowerCase().includes(text));
  if (tags.length === 0) return new Set();
  const rows = db.all<{ note_seq: number }>("SELECT note_seq FROM note_tags WHERE tag_seq IN (SELECT value FROM json_each(?))", JSON.stringify(tags.map(({ seq }) => seq)));
  return new Set(rows.map(({ note_seq }) => note_seq));
}
