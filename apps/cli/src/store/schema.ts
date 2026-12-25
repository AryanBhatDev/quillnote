/**
 * The database's tables, as numbered steps. A step that has shipped never
 * changes; a new version adds a step. The number is `PRAGMA user_version`.
 *
 * 0.2's SQLite file is version 1, and 0.2 refuses to open anything higher, so
 * the first version here is 2. There is no step from 1 to 2: 0.2 notes are only
 * moved with the user's consent, by copying them into a new database (#36).
 */
export interface Step {
  version: number;
  sql: string;
}

/** `PRAGMA application_id`, so another program's database is never mistaken for notes ("quil"). */
export const APPLICATION_ID = 0x7175696c;

/**
 * What made the text in the search index. Taking a note out of the index needs exactly
 * the text that was put in, so an index made by other rules is made again. Raise the
 * number when `indexed` in search-text.ts changes. The rest is Unicode's version, which
 * decides what a letter is and can change with Bun.
 */
export const SEARCH_MADE_BY = `1/${process.versions.unicode ?? process.versions.icu ?? ""}`;

/**
 * The full-text index. It holds nothing that can't be made again from the notes.
 * A rebuild makes the next generation under new names, because SQLite can't always
 * drop a damaged table; so other steps must take the names from search_state.
 *
 * search: one row per note, whose rowid is notes.seq.
 * - content='' : the index is given text prepared by `indexed`, and keeps no copy of it.
 *   Reading the notes themselves (content=view) took a 100 KB save 4 to 6 ms; this takes 2.
 * - remove_diacritics 0 : `indexed` has done that, and more than SQLite knows how to.
 * - categories: marks are part of a word (Hindi vowels), and U+E000 begins an emoji's number.
 * - prefix '1 2' : one- and two-letter searches while typing. One letter took 6 ms without
 *   it and 1 ms with it, and it adds nothing measurable to a save. Longer prefixes match few enough words.
 * - detail is left at full, because phrases need positions.
 * Tags aren't here: tags.path finds them, and renaming a tag would otherwise re-index
 * every note that has it.
 *
 * words: every word in the index, for quill find, which also matches inside words.
 * A trigram index does that too, but took a 100 KB save from 4 to 8 ms at best.
 * Words no longer in any note stay until a rebuild; they cost a little time and no wrong results.
 */
export const searchTables = (generation: number): string => {
  const { search, words } = searchNames(generation);
  return `
CREATE VIRTUAL TABLE ${search} USING fts5 (
  title, body, content = '',
  tokenize = "unicode61 remove_diacritics 0 categories 'L* N* M* Co'", prefix = '1 2'
);
CREATE TABLE ${words} (word TEXT PRIMARY KEY) STRICT, WITHOUT ROWID;
`;
};

export const searchNames = (generation: number) =>
  generation === 1 ? { search: "search", words: "words" } : { search: `search_${generation}`, words: `words_${generation}` };

export const STEPS: readonly Step[] = [
  {
    version: 2,
    sql: `
-- Notebooks nest through parent_id. Neither a notebook inside another nor a note
-- goes away with its notebook: the delete fails until the caller moves them.
CREATE TABLE notebooks (
  seq INTEGER PRIMARY KEY,
  parent_seq INTEGER REFERENCES notebooks ON DELETE RESTRICT,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX notebooks_by_name ON notebooks (coalesce(parent_seq, 0), name);

-- One row per note, without its text, so a list reads about 100 bytes a note.
-- id is what people type; seq is the short key every other table points at.
-- revision goes up by one on each save, and a save says which one it started from.
-- Timestamps are ISO-8601 text, kept exactly as 0.2 wrote them.
-- trashed_at is when the note went to Trash; the row stays whole, so restoring is one update.
-- trashed_passed is what trash_clock said then.
CREATE TABLE notes (
  seq INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  notebook_seq INTEGER REFERENCES notebooks ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  favorite INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  trashed_at TEXT,
  trashed_passed INTEGER
) STRICT;
CREATE INDEX notes_recent ON notes (updated_at DESC, seq) WHERE trashed_at IS NULL;
CREATE INDEX notes_in_notebook ON notes (notebook_seq, updated_at DESC) WHERE trashed_at IS NULL;
CREATE INDEX notes_in_trash ON notes (trashed_at) WHERE trashed_at IS NOT NULL;
-- For [[Title]]: finding a note by its title.
CREATE INDEX notes_by_title ON notes (title COLLATE NOCASE);

-- How much time quill has seen go by, in milliseconds, and when it last looked. Trash
-- isn't emptied by the date alone, because the computer's clock can be wrong (trash.ts).
CREATE TABLE trash_clock (
  one INTEGER PRIMARY KEY CHECK (one = 1),
  seen_at INTEGER NOT NULL,
  passed INTEGER NOT NULL
) STRICT;

-- The Markdown, apart from the note so lists never read it.
CREATE TABLE bodies (
  note_seq INTEGER PRIMARY KEY REFERENCES notes ON DELETE CASCADE,
  body TEXT NOT NULL
) STRICT;

-- A nested tag is its whole path, such as work/api. Everything under work is the
-- range from 'work/' to 'work0' of the unique index ('0' follows '/').
CREATE TABLE tags (
  seq INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE
) STRICT;

-- A note's tags in the order they were typed.
CREATE TABLE note_tags (
  note_seq INTEGER NOT NULL REFERENCES notes ON DELETE CASCADE,
  position INTEGER NOT NULL,
  tag_seq INTEGER NOT NULL REFERENCES tags ON DELETE RESTRICT,
  PRIMARY KEY (note_seq, position)
) STRICT, WITHOUT ROWID;
CREATE INDEX note_tags_by_tag ON note_tags (tag_seq, note_seq);

-- [[Title#heading|label]] as written, in order. target_seq is empty while no note
-- has that title, and creating one fills it in. Backlinks read links_to.
CREATE TABLE links (
  source_seq INTEGER NOT NULL REFERENCES notes ON DELETE CASCADE,
  position INTEGER NOT NULL,
  title TEXT NOT NULL,
  heading TEXT,
  label TEXT,
  target_seq INTEGER REFERENCES notes ON DELETE SET NULL,
  PRIMARY KEY (source_seq, position)
) STRICT, WITHOUT ROWID;
CREATE INDEX links_to ON links (target_seq, source_seq);
CREATE INDEX links_missing ON links (title COLLATE NOCASE) WHERE target_seq IS NULL;

-- Checklist lines, copied out of the text so the task view reads no bodies.
-- due is the date in due:2026-12-24.
CREATE TABLE tasks (
  note_seq INTEGER NOT NULL REFERENCES notes ON DELETE CASCADE,
  line INTEGER NOT NULL,
  text TEXT NOT NULL,
  done INTEGER NOT NULL,
  due TEXT,
  PRIMARY KEY (note_seq, line)
) STRICT, WITHOUT ROWID;
CREATE INDEX tasks_by_due ON tasks (done, due);

-- Earlier versions of a note, whole, so each can be read or thinned on its own.
-- tags is a JSON array: history must not change when a tag is renamed.
CREATE TABLE revisions (
  seq INTEGER PRIMARY KEY,
  note_seq INTEGER NOT NULL REFERENCES notes ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tags TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  UNIQUE (note_seq, revision)
) STRICT;

-- Searches kept by name, and the ones typed lately.
CREATE TABLE saved_searches (
  seq INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  query TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE recent_searches (
  query TEXT PRIMARY KEY,
  used_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;

-- Custom metadata on a note, one value per key.
CREATE TABLE properties (
  note_seq INTEGER NOT NULL REFERENCES notes ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (note_seq, key)
) STRICT, WITHOUT ROWID;
CREATE INDEX properties_by_key ON properties (key, value);

-- Each file of 0.2 notes that was moved in here. finished is 0 until the file itself
-- has been renamed to backup, so a move that was stopped is finished, not repeated.
CREATE TABLE moves (
  seq INTEGER PRIMARY KEY,
  sha256 TEXT NOT NULL,
  backup TEXT NOT NULL,
  finished INTEGER NOT NULL DEFAULT 0
) STRICT;

-- What each moved note was then, as a digest. When someone goes back to 0.2 for a
-- while, this tells which side has changed a note since.
CREATE TABLE moved_notes (
  id TEXT NOT NULL,
  digest TEXT NOT NULL,
  move_seq INTEGER NOT NULL REFERENCES moves,
  PRIMARY KEY (id, digest)
) STRICT, WITHOUT ROWID;

-- Which search tables are in use, and what made them. See searchTables and search.ts.
-- made_by is empty while the index is known to be damaged, and "outdated" once this version saved
-- without another version's index. Saves then leave it alone.
CREATE TABLE search_state (
  only INTEGER PRIMARY KEY CHECK (only = 1),
  generation INTEGER NOT NULL,
  made_by TEXT NOT NULL
) STRICT;
INSERT INTO search_state VALUES (1, 1, '${SEARCH_MADE_BY}');
${searchTables(1)}`,
  },
];
