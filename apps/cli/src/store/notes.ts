import { createNote, type NewNote, type Note, type NoteChanges, type NoteSummary, updateNote } from "../note.js";
import { QuillError } from "../errors.js";
import { type Db, failureOf } from "./driver.js";
import { checkpointIfLarge, checkVersion, explain, openDatabase, transaction } from "./open.js";
import { dropOld, generationOf, type Hit, highlighter, knownDamaged, lookUp, mayContain, needsRebuild, NoIndex, readTitles, rebuild, reindex, setAside, type Text, type Titles } from "./search.js";

/** A notebook, in the order and at the depth it's shown. */
export interface Notebook {
  seq: number;
  name: string;
  /** How many notebooks it's inside. */
  depth: number;
  /** The notes directly in it. */
  noteIds: ReadonlySet<string>;
}

/** A whole note, with the revision a later save has to start from. */
export interface OpenNote extends Note {
  revision: number;
}

/**
 * What became of a save. `conflict` means the note had changed since it was
 * read: it was left as it is, and this text is in `note`, a new note.
 */
export interface Saved {
  note: OpenNote;
  conflict: boolean;
}

/**
 * The notes in one folder. Nothing is created until the first write, and
 * reading an empty folder finds no notes. Every method either finishes or
 * changes nothing, and fails with a QuillError where the user can fix it.
 * Orders are most recently edited first.
 */
export interface Notes {
  /** Fails now if the notes can't be opened, instead of after someone has written one. */
  check(): void;
  /** Every note, or those with exactly this tag. Never reads any text. */
  list(filter?: { tag?: string }): NoteSummary[];
  /** Every notebook, each followed by the ones inside it. */
  notebooks(): Notebook[];
  /** The notes whose id starts with `prefix`; an exact id is the only match for itself. At most `limit`, and how many there are. */
  withPrefix(prefix: string, limit: number): { total: number; notes: NoteSummary[] };
  get(id: string): OpenNote | undefined;
  /** Every note with its text, one at a time. Slow with many notes: it's for exports and exact search. */
  each(filter?: { tag?: string }): Iterable<Note>;
  /**
   * The best matches for what someone typed, at most `limit`. Terms match whole
   * words and beginnings, in the title, text or tags, whatever the accents; then come
   * titles spelled almost like it. `notebook` is the seq of the only one to look in. Any text is allowed. lookUp in search.ts has the order.
   */
  search(query: string, limit?: number, notebook?: number): Hit[];
  /** The notes with exactly this text somewhere in the title, text or a tag, even inside a word. Case is ignored. */
  containing(text: string): Iterable<Note>;
  /** Something the user should know, once: that the search index was damaged, and what became of it. */
  notice(): string | undefined;
  create(input: NewNote): OpenNote;
  /** Replaces the title, text and tags of the note, if it's still at `revision`. Undefined when the note is gone. */
  update(id: string, revision: number, changes: NoteChanges): Saved | undefined;
  /** Deletes the note for good. False when there was none. */
  remove(id: string): boolean;
  /** Adds whole notes as they are, ids and timestamps included: all of them or none. */
  import(notes: Iterable<Note>): void;
  close(): void;
}

interface Row {
  seq: number;
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  revision: number;
  /** A JSON array, or null. */
  tags: string | null;
  body: string;
}

// The inner query reads note_tags in key order, which is the order the tags were typed.
const TAGS = `(SELECT json_group_array(path) FROM (
  SELECT tags.path FROM note_tags JOIN tags ON tags.seq = note_tags.tag_seq
  WHERE note_tags.note_seq = notes.seq ORDER BY note_tags.position)) AS tags`;
const SUMMARY = `notes.seq, notes.id, notes.title, notes.created_at, notes.updated_at, ${TAGS}`;
const WHOLE = `${SUMMARY}, notes.revision, bodies.body FROM notes JOIN bodies ON bodies.note_seq = notes.seq`;
const TAGGED = "AND EXISTS (SELECT 1 FROM note_tags JOIN tags ON tags.seq = tag_seq WHERE note_seq = notes.seq AND path = ?)";
const RECENT = "ORDER BY notes.updated_at DESC, notes.seq";

/** The queries, exported so the benchmark can print their plans. */
export const QUERIES = {
  // Every note's tags are read in one go: a query per note takes half the time of the whole list.
  list: `SELECT notes.seq, notes.id, notes.title, notes.created_at, notes.updated_at FROM notes WHERE trashed_at IS NULL ${RECENT}`,
  tags: "SELECT note_seq, path FROM note_tags JOIN tags ON tags.seq = tag_seq ORDER BY note_seq, note_tags.position",
  listTagged: `SELECT ${SUMMARY} FROM notes WHERE trashed_at IS NULL ${TAGGED} ${RECENT}`,
  each: `SELECT ${WHOLE} WHERE trashed_at IS NULL ${RECENT}`,
  eachTagged: `SELECT ${WHOLE} WHERE trashed_at IS NULL ${TAGGED} ${RECENT}`,
  notebooks: "SELECT seq, parent_seq, name FROM notebooks ORDER BY position, name COLLATE NOCASE",
  inNotebooks: "SELECT id, notebook_seq FROM notes WHERE trashed_at IS NULL AND notebook_seq IS NOT NULL",
  get: `SELECT ${WHOLE} WHERE trashed_at IS NULL AND notes.id = ?`,
  prefix: `SELECT ${SUMMARY} FROM notes WHERE trashed_at IS NULL AND id >= ? AND id < ? ${RECENT} LIMIT ?`,
  some: `SELECT ${WHOLE} WHERE trashed_at IS NULL AND notes.seq IN (SELECT value FROM json_each(?)) ${RECENT}`,
  prefixCount: "SELECT count(*) AS total FROM notes WHERE trashed_at IS NULL AND id >= ? AND id < ?",
} as const;

const summary = (row: Row): NoteSummary => ({
  id: row.id,
  title: row.title,
  tags: JSON.parse(row.tags ?? "[]") as string[],
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
const whole = (row: Row): Note => ({ ...summary(row), body: row.body });

/** Runs several reads that all see the notes as they were at the first one. Unlike `transaction`, it never waits for a program that's writing. */
function snapshot<T>(db: Db, work: () => T): T {
  db.exec("BEGIN");
  try {
    return work();
  } finally {
    db.exec("COMMIT");
  }
}

export function openNotes(dir: string, now: () => Date = () => new Date()): Notes {
  let db: Db | undefined;
  let notice: string | undefined;
  /** Titles as of a version of the database, which other programs' saves change, and of our own changes to titles. */
  let titles: (Titles & { version: string }) | undefined;
  let renames = 0;

  const attempt = <T>(work: () => T): T => {
    try {
      return work();
    } catch (error) {
      throw explain(error, dir);
    }
  };
  /** Runs `work` on the database, or gives `empty` when there isn't one yet. */
  const read = <T>(empty: T, work: (db: Db) => T): T => attempt(() => ((db ??= openDatabase(dir, false)) ? work(db) : empty));
  const write = <T>(work: (db: Db) => T): T => attempt(() => {
    const open = (db ??= openDatabase(dir, true)!);
    const save = () => transaction(open, () => {
      checkVersion(open, dir);
      return work(open);
    });
    const used = generationOf(open);
    let result: T;
    try {
      result = save();
    } catch (error) {
      if (failureOf(error) !== "damaged") throw error;
      // Perhaps only the index is. If the notes are, this fails too.
      repair(open, used);
      result = save();
    }
    checkpointIfLarge(open, dir);
    return result;
  });

  /**
   * Makes the search index again, unless another program has since `used`, the one that
   * didn't work. When that isn't possible, saves and exact search go on without it.
   */
  const repair = (open: Db, used: number): boolean => {
    let why = "The search index was damaged, so quill made it again from your notes.";
    try {
      const wanted = transaction(open, () => {
        if (needsRebuild(open)) {
          if (!knownDamaged(open)) why = "The search index came from another version of quill, so it was made again.";
        } else if (generationOf(open) !== used) return false;
        else setAside(open);
        return true;
      });
      // Every program that found the damage waits here, and only the first has anything to do.
      const made = wanted && transaction(open, () => {
        if (!needsRebuild(open)) return false;
        rebuild(open);
        return true;
      });
      if (!made) return true;
      notice = `${why} The notes are fine.`;
      try {
        transaction(open, () => dropOld(open));
      } catch {
        // It's only taking up room.
      }
      checkpointIfLarge(open, dir);
      return true;
    } catch {
      notice = "The search index is damaged and couldn't be made again. Search may miss notes, but nothing is missing from the notes themselves.";
      return false;
    }
  };
  /** Runs a search, making the index again first if it has to be. Throws NoIndex when there's no usable one. */
  const withIndex = <T>(open: Db, work: () => T): T => {
    const used = generationOf(open);
    if (needsRebuild(open) && !repair(open, used)) throw new NoIndex();
    // Another program may replace the index meanwhile; in a snapshot the old one stays readable.
    const search = () => snapshot(open, work);
    const now = generationOf(open);
    try {
      return search();
    } catch (error) {
      if (failureOf(error) !== "damaged") throw error;
      if (!repair(open, now)) throw new NoIndex();
      return search();
    }
  };
  const currentTitles = (open: Db): Titles => {
    const version = `${open.get<{ data_version: number }>("PRAGMA data_version")!.data_version} ${renames}`;
    if (titles?.version !== version) titles = { ...readTitles(open), version };
    return titles;
  };

  const taken = (db: Db) => ({ has: (id: string) => db.get("SELECT 1 FROM notes WHERE id = ?", id) !== undefined });
  const find = (db: Db, id: string) => db.get<Row>(QUERIES.get, id);
  const create = (db: Db, input: NewNote): OpenNote => {
    const note = createNote(input, taken(db), now());
    renames++;
    insert(db, note);
    return { ...note, revision: 1 };
  };

  return {
    check: () => read(undefined, () => undefined),

    list: ({ tag } = {}) =>
      read([], (db) => {
        if (tag !== undefined) return db.all<Row>(QUERIES.listTagged, tag).map(summary);
        return snapshot(db, () => {
          const tags = new Map<number, string[]>();
          for (const { note_seq, path } of db.all<{ note_seq: number; path: string }>(QUERIES.tags)) {
            const paths = tags.get(note_seq);
            if (paths) paths.push(path);
            else tags.set(note_seq, [path]);
          }
          return db
            .all<Omit<Row, "tags" | "body" | "revision">>(QUERIES.list)
            .map((row) => ({ id: row.id, title: row.title, tags: tags.get(row.seq) ?? [], createdAt: row.created_at, updatedAt: row.updated_at }));
        });
      }),

    notebooks: () =>
      read([], (db) => {
        const rows = db.all<{ seq: number; parent_seq: number | null; name: string }>(QUERIES.notebooks);
        const noteIds = new Map(rows.map((row) => [row.seq, new Set<string>()]));
        if (rows.length) {
          for (const note of db.all<{ id: string; notebook_seq: number }>(QUERIES.inNotebooks)) noteIds.get(note.notebook_seq)?.add(note.id);
        }
        const inside = (parent: number | null, depth: number): Notebook[] =>
          rows
            .filter((row) => row.parent_seq === parent)
            .flatMap(({ seq, name }) => [{ seq, name, depth, noteIds: noteIds.get(seq)! }, ...inside(seq, depth + 1)]);
        return inside(null, 0);
      }),

    withPrefix: (prefix, limit) =>
      read({ total: 0, notes: [] }, (db) => {
        const exact = find(db, prefix);
        if (exact) return { total: 1, notes: [summary(exact)] };
        // No id has a character after U+10FFFF, so this range is everything that starts with the prefix.
        const range = [prefix, `${prefix}\u{10FFFF}`] as const;
        return {
          total: db.get<{ total: number }>(QUERIES.prefixCount, ...range)!.total,
          notes: db.all<Row>(QUERIES.prefix, ...range, limit).map(summary),
        };
      }),

    get: (id) =>
      read(undefined, (db) => {
        const row = find(db, id);
        return row && { ...whole(row), revision: row.revision };
      }),

    *each({ tag } = {}) {
      try {
        db ??= openDatabase(dir, false);
        if (!db) return;
        const rows = tag === undefined ? db.each<Row>(QUERIES.each) : db.each<Row>(QUERIES.eachTagged, tag);
        for (const row of rows) yield whole(row);
      } catch (error) {
        throw explain(error, dir);
      }
    },

    search: (query, limit = 50, notebook) =>
      read([], (db) => {
        let found;
        try {
          found = withIndex(db, () => lookUp(db, query, limit, () => currentTitles(db), notebook));
        } catch (error) {
          if (error instanceof NoIndex) throw new QuillError("Search doesn't work, because its index is damaged and can't be made again here.", "Your notes are fine. quill find <text> still finds exact text.");
          throw error;
        }
        const highlight = highlighter(query);
        const hits: Hit[] = [];
        for (const one of found) {
          const row = db.get<Row>(`SELECT ${WHOLE} WHERE trashed_at IS NULL AND notes.seq = ?`, one.seq);
          if (row) hits.push(highlight(summary(row), row.body, one));
        }
        return hits;
      }),

    *containing(text) {
      const wanted = text.toLowerCase();
      const has = (note: Note) => [note.title, note.body, ...note.tags].some((field) => field.toLowerCase().includes(wanted));
      const seqs = read([], (db) => {
        try {
          return withIndex(db, () => mayContain(db, wanted));
        } catch (error) {
          // Reading every note needs no index.
          if (error instanceof NoIndex) return undefined;
          throw error;
        }
      });
      try {
        const rows = !db ? [] : seqs ? db.each<Row>(QUERIES.some, JSON.stringify(seqs)) : db.each<Row>(QUERIES.each);
        for (const row of rows) {
          const note = whole(row);
          if (has(note)) yield note;
        }
      } catch (error) {
        throw explain(error, dir);
      }
    },

    notice() {
      const said = notice;
      notice = undefined;
      return said;
    },

    create: (input) => write((db) => create(db, input)),

    update: (id, revision, changes) =>
      write((db) => {
        const row = find(db, id);
        if (!row) return undefined;
        if (row.revision !== revision) return { note: create(db, changes), conflict: true };
        const note = updateNote(whole(row), changes, now());
        if (note.title !== row.title) renames++;
        replace(db, row.seq, note);
        return { note: { ...note, revision: revision + 1 }, conflict: false };
      }),

    remove(id) {
      if (!read(false, (db) => find(db, id) !== undefined)) return false;
      return write((db) => {
        const row = db.get<Text & { seq: number }>("SELECT seq, title, body FROM notes JOIN bodies ON note_seq = seq WHERE id = ?", id);
        if (!row) return false;
        renames++;
        reindex(db, row.seq, row, undefined);
        db.run("DELETE FROM notes WHERE seq = ?", row.seq);
        dropUnusedTags(db);
        return true;
      });
    },

    import: (notes) => {
      // Kept, because a damaged index makes `write` start over, and `notes` may only be readable once.
      const all = Array.isArray(notes) ? (notes as readonly Note[]) : [...notes];
      write((db) => {
        renames++;
        const known = new Set<string>();
        for (const note of all) insert(db, note, known);
      });
    },

    close() {
      db?.close();
      db = undefined;
    },
  };
}

/** The note with this id, wherever it is, and its key. */
export function stored(db: Db, id: string): { seq: number; note: Note } | undefined {
  const row = db.get<Row>(`SELECT ${WHOLE} WHERE notes.id = ?`, id);
  return row && { seq: row.seq, note: whole(row) };
}

/** Changes the title, text, tags and time of the last edit. Call it in a transaction. */
export function replace(db: Db, seq: number, note: Note): void {
  const before = db.get<Text>("SELECT title, body FROM notes JOIN bodies ON note_seq = seq WHERE seq = ?", seq);
  db.run("UPDATE notes SET title = ?, updated_at = ?, revision = revision + 1 WHERE seq = ?", note.title, note.updatedAt, seq);
  db.run("UPDATE bodies SET body = ? WHERE note_seq = ?", note.body, seq);
  db.run("DELETE FROM note_tags WHERE note_seq = ?", seq);
  addTags(db, seq, note.tags);
  dropUnusedTags(db);
  reindex(db, seq, before, note);
}

/** Adds a whole note as it is. Call it in a transaction, and with one `known` for many notes (see reindex). */
export function insert(db: Db, note: Note, known?: Set<string>): void {
  const { seq } = db.get<{ seq: number }>(
    "INSERT INTO notes (id, title, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING seq",
    note.id, note.title, note.createdAt, note.updatedAt,
  )!;
  db.run("INSERT INTO bodies (note_seq, body) VALUES (?, ?)", seq, note.body);
  addTags(db, seq, note.tags);
  reindex(db, seq, undefined, note, known);
}

function addTags(db: Db, seq: number, tags: readonly string[]): void {
  tags.forEach((path, position) => {
    db.run("INSERT INTO tags (path) VALUES (?) ON CONFLICT DO NOTHING", path);
    db.run("INSERT INTO note_tags (note_seq, position, tag_seq) SELECT ?, ?, seq FROM tags WHERE path = ?", seq, position, path);
  });
}

const dropUnusedTags = (db: Db) =>
  db.run("DELETE FROM tags WHERE NOT EXISTS (SELECT 1 FROM note_tags WHERE tag_seq = tags.seq)");
