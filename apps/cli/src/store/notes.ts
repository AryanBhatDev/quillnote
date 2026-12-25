import { createNote, type NewNote, type Note, type ListedNote, type NoteChanges, type NoteSummary, type Placement, updateNote } from "../note.js";
import { QuillError } from "../errors.js";
import { countTags, type TagCount } from "../tags.js";
import { type Db, failureOf, type Value } from "./driver.js";
import * as books from "./notebooks.js";
import type { Notebook, NotebookContents, NotebookRemoved } from "./notebooks.js";
import * as bin from "./trash.js";
import { checkpointIfLarge, checkVersion, explain, openDatabase, transaction } from "./open.js";
import { dropOld, generationOf, type Hit, highlighter, knownDamaged, lookUp, mayContain, needsRebuild, NoIndex, readTitles, rebuild, reindex, setAside, type Text, type Titles } from "./search.js";

export type { Notebook, NotebookContents, NotebookRemoved } from "./notebooks.js";

/** Which notes to read. Each part narrows it; none is every note. */
export interface Filter {
  /** This tag or one under it: `work` finds `work/api` too. */
  tag?: string;
  /** The key of a notebook: its notes and those of the notebooks inside it. */
  notebook?: number;
  favorite?: true;
  pinned?: true;
  /** Only archived notes, or only the others. */
  archived?: boolean;
  /** Only notes in Trash, the last deleted first. Without it, none of them. */
  trashed?: true;
  /** At most this many, the ones edited last. */
  limit?: number;
}

export interface Marks {
  favorite?: boolean;
  pinned?: boolean;
  archived?: boolean;
}

/** A whole note, with the revision a later save has to start from. */
export interface OpenNote extends Note, Placement {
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
  /** Never reads any text. */
  list(filter?: Filter): ListedNote[];
  count(filter?: Filter): number;
  /** Whether a note has exactly this tag. */
  hasTag(tag: string): boolean;
  /** Every tag, with how many notes have it or one under it, without archived ones. */
  tags(): TagCount[];
  /** Every notebook, each followed by the ones inside it. */
  notebooks(): Notebook[];
  /** What `removeNotebook` would move, to say so first. */
  notebookContents(notebook: number): NotebookContents;
  /** Returns its key. `parent` is null for one that isn't inside another. */
  createNotebook(name: string, parent: number | null): number;
  renameNotebook(notebook: number, name: string): void;
  /** Fails when it would end up inside itself. */
  moveNotebook(notebook: number, parent: number | null): void;
  /** Never deletes a note: what it holds moves one level up. */
  removeNotebook(notebook: number): NotebookRemoved;
  /** Puts these notes in a notebook, or in none: all of them, or it fails. */
  moveNotes(ids: readonly string[], notebook: number | null): void;
  /** Changes these notes' marks: all of them, or it fails. */
  mark(ids: readonly string[], marks: Marks): void;
  /** The notes whose id starts with `prefix`; an exact id is the only match for itself. At most `limit`, and how many there are. */
  withPrefix(prefix: string, limit: number, where?: { trashed: boolean }): { total: number; notes: NoteSummary[] };
  /** `trashed` looks in Trash instead. */
  get(id: string, where?: { trashed: boolean }): OpenNote | undefined;
  /** Every note with its text, one at a time. Slow with many notes: it's for exports and exact search. */
  each(filter?: Filter): Iterable<Note & Placement>;
  /**
   * The best matches for what someone typed, at most `limit`. Terms match whole
   * words and beginnings, in the title, text or tags, whatever the accents; then come
   * titles spelled almost like it. Only notes that `filter` leaves are looked at. Any text is allowed. lookUp in search.ts has the order.
   */
  search(query: string, limit?: number, filter?: Filter): Hit[];
  /** The notes with exactly this text somewhere in the title, text or a tag, even inside a word. Case is ignored. */
  containing(text: string): Iterable<Note & Placement>;
  /** Something the user should know, once: that the search index was damaged, and what became of it. */
  notice(): string | undefined;
  create(input: NewNote): OpenNote;
  /** Replaces the title, text and tags of the note, if it's still at `revision`. Undefined when the note is gone. */
  update(id: string, revision: number, changes: NoteChanges): Saved | undefined;
  /** Moves these notes to Trash, all or none. One that's already there or gone is left alone. Returns how many moved. */
  trash(ids: readonly string[]): number;
  /** Brings notes back from Trash as they were: all of them, or it fails. */
  restore(ids: readonly string[]): void;
  /** Deletes for good those of these notes that are in Trash. Ask first. Returns how many. */
  deleteForever(ids: readonly string[]): number;
  /**
   * Deletes for good the notes that have been in Trash for 30 days, for about `ms`
   * at most, so nobody waits long for the write lock. `more` when some are left.
   */
  cleanTrash(ms: number): { deleted: number; more: boolean };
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
  notebook_seq: number | null;
  favorite: number;
  pinned: number;
  archived_at: string | null;
  trashed_at: string | null;
  revision: number;
  /** A JSON array, or null. */
  tags: string | null;
  body: string;
}

// The inner query reads note_tags in key order, which is the order the tags were typed.
const TAGS = `(SELECT json_group_array(path) FROM (
  SELECT tags.path FROM note_tags JOIN tags ON tags.seq = note_tags.tag_seq
  WHERE note_tags.note_seq = notes.seq ORDER BY note_tags.position)) AS tags`;
const ROW = "notes.seq, notes.id, notes.title, notes.created_at, notes.updated_at, notes.notebook_seq, notes.favorite, notes.pinned, notes.archived_at, notes.trashed_at";
const SUMMARY = `${ROW}, ${TAGS}`;
const WHOLE = `${SUMMARY}, notes.revision, bodies.body FROM notes JOIN bodies ON bodies.note_seq = notes.seq`;
const RECENT = "ORDER BY notes.updated_at DESC, notes.seq";

/** The queries that aren't built from a filter. */
const QUERIES = {
  // Every note's tags are read in one go: a query per note takes half the time of the whole list.
  tags: "SELECT note_seq, path FROM note_tags JOIN tags ON tags.seq = tag_seq ORDER BY note_seq, note_tags.position",
  tagsInUse: "SELECT note_seq, path FROM note_tags JOIN tags ON tags.seq = tag_seq JOIN notes ON notes.seq = note_seq WHERE trashed_at IS NULL AND archived_at IS NULL ORDER BY note_seq",
  get: `SELECT ${WHOLE} WHERE notes.id = ? AND (trashed_at IS NOT NULL) = ?`,
  prefix: `SELECT ${SUMMARY} FROM notes WHERE id >= ? AND id < ? AND (trashed_at IS NOT NULL) = ? ${RECENT} LIMIT ?`,
  prefixCount: "SELECT count(*) AS total FROM notes WHERE id >= ? AND id < ? AND (trashed_at IS NOT NULL) = ?",
  some: `SELECT ${WHOLE} WHERE trashed_at IS NULL AND notes.seq IN (SELECT value FROM json_each(?)) ${RECENT}`,
} as const;

/** Everything after SELECT and its columns for the notes in `filter`, exported so their plans can be printed. */
export function matching(filter: Filter): { sql: string; values: Value[] } {
  const { sql, values } = conditions(filter);
  const { limit } = filter;
  const order = filter.trashed ? "ORDER BY notes.trashed_at DESC, notes.seq" : RECENT;
  return { sql: `WHERE ${sql} ${order}${limit === undefined ? "" : " LIMIT ?"}`, values: limit === undefined ? values : [...values, limit] };
}

/** The filter as one condition on `notes`, for a query with an order of its own. */
function within(filter: Filter): { sql: string; values: Value[]; trashed: boolean } {
  const trashed = filter.trashed ?? false;
  if (filter.limit === undefined) return { ...conditions(filter), trashed };
  const { sql, values } = matching(filter);
  return { sql: `notes.seq IN (SELECT notes.seq FROM notes ${sql})`, values, trashed };
}

function conditions({ tag, notebook, favorite, pinned, archived, trashed }: Filter): { sql: string; values: Value[] } {
  const values: Value[] = [];
  let where = `trashed_at IS ${trashed ? "NOT NULL" : "NULL"}`;
  if (tag !== undefined) {
    // Everything under work is the range from work/ to work0; see the tags table.
    where += " AND notes.seq IN (SELECT note_seq FROM tags JOIN note_tags ON tag_seq = tags.seq WHERE path = ? OR (path >= ? AND path < ?))";
    values.push(tag, `${tag}/`, `${tag}0`);
  }
  if (notebook !== undefined) {
    where += ` AND notebook_seq IN (${books.NOTEBOOK_QUERIES.inside})`;
    values.push(notebook);
  }
  if (favorite) where += " AND favorite = 1";
  if (pinned) where += " AND pinned = 1";
  if (archived !== undefined) where += ` AND archived_at IS ${archived ? "NOT NULL" : "NULL"}`;
  return { sql: where, values };
}

const summary = (row: Omit<Row, "body" | "revision">): NoteSummary => ({
  id: row.id,
  title: row.title,
  tags: JSON.parse(row.tags ?? "[]") as string[],
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
const whole = (row: Row): Note => ({ ...summary(row), body: row.body });

type Paths = ReturnType<typeof books.readPaths>;
const placement = (row: Pick<Row, "notebook_seq" | "favorite" | "pinned" | "archived_at" | "trashed_at">, paths: Paths): Placement => ({
  notebook: row.notebook_seq === null ? null : (paths.get(row.notebook_seq) ?? null),
  favorite: row.favorite === 1,
  pinned: row.pinned === 1,
  archivedAt: row.archived_at,
  ...(row.trashed_at === null ? {} : { trashedAt: row.trashed_at }),
});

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
  const find = (db: Db, id: string, trashed = false) => db.get<Row>(QUERIES.get, id, Number(trashed));
  /** The same note with where it's kept. */
  const placed = (db: Db, row: Row, note: Note, revision: number): OpenNote => ({ ...note, ...placement(row, row.notebook_seq === null ? new Map() : books.readPaths(db)), revision });
  const create = (db: Db, input: NewNote): OpenNote => {
    const note = createNote(input, taken(db), now());
    if (input.notebook != null) books.requireNotebook(db, input.notebook);
    renames++;
    const seq = insert(db, note);
    if (input.notebook != null) db.run("UPDATE notes SET notebook_seq = ? WHERE seq = ?", input.notebook, seq);
    return placed(db, find(db, note.id)!, note, 1);
  };
  /** Runs `sql` on each of these notes, with `values` before the id. */
  const change = (ids: readonly string[], sql: string, ...values: Value[]) => (db: Db) => {
    for (const id of ids) {
      if (!db.run(`${sql} WHERE id = ? AND trashed_at IS NULL`, ...values, id)) {
        throw new QuillError(`The note ${id} isn't there any more.`, "Another program may have deleted it. No note was changed.");
      }
    }
  };

  return {
    check: () => read(undefined, () => undefined),

    list: (filter = {}) =>
      read([], (db) =>
        snapshot(db, () => {
          const { sql, values } = matching(filter);
          const paths = books.readPaths(db);
          // For a part of the notes, asking for the tags of each is less than reading all.
          if (filter.tag !== undefined || filter.notebook !== undefined || filter.limit !== undefined) {
            return db.all<Row>(`SELECT ${SUMMARY} FROM notes ${sql}`, ...values).map((row) => ({ ...summary(row), ...placement(row, paths) }));
          }
          const tags = tagsByNote(db, QUERIES.tags);
          return db.all<Omit<Row, "tags" | "body" | "revision">>(`SELECT ${ROW} FROM notes ${sql}`, ...values).map((row) => ({
            id: row.id, title: row.title, tags: tags.get(row.seq) ?? [], createdAt: row.created_at, updatedAt: row.updated_at, ...placement(row, paths),
          }));
        }),
      ),

    count: (filter = {}) =>
      read(0, (db) => {
        const { sql, values } = matching(filter);
        return db.get<{ n: number }>(`SELECT count(*) AS n FROM (SELECT 1 FROM notes ${sql})`, ...values)!.n;
      }),

    hasTag: (tag) => read(false, (db) => db.get("SELECT 1 FROM tags JOIN note_tags ON tag_seq = tags.seq JOIN notes ON notes.seq = note_seq WHERE path = ? AND trashed_at IS NULL LIMIT 1", tag) !== undefined),

    tags: () => read([], (db) => countTags(tagsByNote(db, QUERIES.tagsInUse).values())),

    notebooks: () => read([], (db) => snapshot(db, () => books.readNotebooks(db))),
    notebookContents: (notebook) => read({ notes: 0, notebooks: 0 }, (db) => snapshot(db, () => books.contents(db, notebook))),
    createNotebook: (name, parent) => write((db) => books.createNotebook(db, name, parent)),
    renameNotebook: (notebook, name) => write((db) => books.renameNotebook(db, notebook, name)),
    moveNotebook: (notebook, parent) => write((db) => books.moveNotebook(db, notebook, parent)),
    removeNotebook: (notebook) => write((db) => books.removeNotebook(db, notebook)),

    moveNotes: (ids, notebook) =>
      write((db) => {
        if (notebook !== null) books.requireNotebook(db, notebook);
        change(ids, "UPDATE notes SET notebook_seq = ?", notebook)(db);
      }),

    mark: (ids, { favorite, pinned, archived }) =>
      write((db) => {
        if (favorite !== undefined) change(ids, "UPDATE notes SET favorite = ?", Number(favorite))(db);
        if (pinned !== undefined) change(ids, "UPDATE notes SET pinned = ?", Number(pinned))(db);
        // Archiving a note again keeps the time it was archived.
        if (archived === true) change(ids, "UPDATE notes SET archived_at = coalesce(archived_at, ?)", now().toISOString())(db);
        if (archived === false) change(ids, "UPDATE notes SET archived_at = NULL")(db);
      }),

    withPrefix: (prefix, limit, { trashed } = { trashed: false }) =>
      read({ total: 0, notes: [] }, (db) => {
        const exact = find(db, prefix, trashed);
        if (exact) return { total: 1, notes: [summary(exact)] };
        // No id has a character after U+10FFFF, so this range is everything that starts with the prefix.
        const range = [prefix, `${prefix}\u{10FFFF}`, Number(trashed)] as const;
        return {
          total: db.get<{ total: number }>(QUERIES.prefixCount, ...range)!.total,
          notes: db.all<Row>(QUERIES.prefix, ...range, limit).map(summary),
        };
      }),

    get: (id, { trashed } = { trashed: false }) =>
      read(undefined, (db) => {
        const row = find(db, id, trashed);
        return row && placed(db, row, whole(row), row.revision);
      }),

    *each(filter = {}) {
      try {
        db ??= openDatabase(dir, false);
        if (!db) return;
        const { sql, values } = matching(filter);
        let paths: Paths | undefined;
        for (const row of db.each<Row>(`SELECT ${WHOLE} ${sql}`, ...values)) {
          // Read once the notes are being read, so both are from the same moment.
          paths ??= books.readPaths(db);
          yield { ...whole(row), ...placement(row, paths) };
        }
      } catch (error) {
        throw explain(error, dir);
      }
    },

    search: (query, limit = 50, filter) =>
      read([], (db) => {
        let found;
        try {
          found = withIndex(db, () => lookUp(db, query, limit, () => (filter?.trashed ? readTitles(db, true) : currentTitles(db)), filter && within(filter)));
        } catch (error) {
          if (error instanceof NoIndex) throw new QuillError("Search doesn't work, because its index is damaged and can't be made again here.", "Your notes are fine. quill find <text> still finds exact text.");
          throw error;
        }
        const highlight = highlighter(query);
        const hits: Hit[] = [];
        const paths = books.readPaths(db);
        for (const one of found) {
          const row = db.get<Row>(`SELECT ${WHOLE} WHERE notes.seq = ? AND (trashed_at IS NOT NULL) = ?`, one.seq, Number(filter?.trashed ?? false));
          if (row) hits.push(highlight({ ...summary(row), ...placement(row, paths) }, row.body, one));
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
        const rows = !db ? [] : seqs ? db.each<Row>(QUERIES.some, JSON.stringify(seqs)) : db.each<Row>(`SELECT ${WHOLE} WHERE trashed_at IS NULL ${RECENT}`);
        let paths: Paths | undefined;
        for (const row of rows) {
          const note = whole(row);
          paths ??= books.readPaths(db!);
          if (has(note)) yield { ...note, ...placement(row, paths) };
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
        if (row.revision !== revision) return { note: create(db, { ...changes, notebook: row.notebook_seq }), conflict: true };
        const note = updateNote(whole(row), changes, now());
        if (note.title !== row.title) renames++;
        replace(db, row.seq, note);
        return { note: placed(db, row, note, revision + 1), conflict: false };
      }),

    trash: (ids) => {
      // Nothing to write isn't a reason to make a database.
      if (!read(false, () => true)) return 0;
      return write((db) => {
        // The titles kept for search leave out notes in Trash.
        renames++;
        return bin.trash(db, ids, now());
      });
    },
    restore: (ids) =>
      write((db) => {
        renames++;
        bin.restore(db, ids);
      }),
    deleteForever: (ids) =>
      write((db) => {
        let deleted = 0;
        for (const id of ids) {
          // Checked under the lock: another program may have restored it since the question.
          const row = db.get<{ seq: number }>("SELECT seq FROM notes WHERE id = ? AND trashed_at IS NOT NULL", id);
          if (row) erase(db, row.seq), deleted++;
        }
        return deleted;
      }),
    cleanTrash(ms) {
      if (!read(false, (db) => db.get("SELECT 1 FROM notes WHERE trashed_at IS NOT NULL LIMIT 1") !== undefined)) return { deleted: 0, more: false };
      return write((db) => {
        const seqs = bin.expired(db, now());
        const start = performance.now();
        let deleted = 0;
        while (deleted < seqs.length && (deleted === 0 || performance.now() - start < ms)) erase(db, seqs[deleted++]!);
        return { deleted, more: deleted < seqs.length };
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

/** Deletes a note and everything about it. */
function erase(db: Db, seq: number): void {
  reindex(db, seq, db.get<Text>("SELECT title, body FROM notes JOIN bodies ON note_seq = seq WHERE seq = ?", seq), undefined);
  const tags = tagsOf(db, seq);
  db.run("DELETE FROM notes WHERE seq = ?", seq);
  dropUnused(db, tags);
}

/** The note with this id, in Trash or not, and its key. */
export function stored(db: Db, id: string): { seq: number; note: Note } | undefined {
  const row = db.get<Row>(`SELECT ${WHOLE} WHERE notes.id = ?`, id);
  return row && { seq: row.seq, note: whole(row) };
}

/** Changes the title, text, tags and time of the last edit. Call it in a transaction. */
export function replace(db: Db, seq: number, note: Note): void {
  const before = db.get<Text>("SELECT title, body FROM notes JOIN bodies ON note_seq = seq WHERE seq = ?", seq);
  db.run("UPDATE notes SET title = ?, updated_at = ?, revision = revision + 1 WHERE seq = ?", note.title, note.updatedAt, seq);
  db.run("UPDATE bodies SET body = ? WHERE note_seq = ?", note.body, seq);
  const tags = tagsOf(db, seq);
  // Most saves change only the text.
  if (tags.map(({ path }) => path).join("\n") !== note.tags.join("\n")) {
    db.run("DELETE FROM note_tags WHERE note_seq = ?", seq);
    addTags(db, seq, note.tags);
    dropUnused(db, tags);
  }
  reindex(db, seq, before, note);
}

/** Adds a whole note as it is and returns its key. Call it in a transaction, and with one `known` for many notes (see reindex). */
export function insert(db: Db, note: Note, known?: Set<string>): number {
  const { seq } = db.get<{ seq: number }>(
    "INSERT INTO notes (id, title, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING seq",
    note.id, note.title, note.createdAt, note.updatedAt,
  )!;
  db.run("INSERT INTO bodies (note_seq, body) VALUES (?, ?)", seq, note.body);
  addTags(db, seq, note.tags);
  reindex(db, seq, undefined, note, known);
  return seq;
}

function tagsByNote(db: Db, sql: string): Map<number, string[]> {
  const tags = new Map<number, string[]>();
  for (const { note_seq, path } of db.all<{ note_seq: number; path: string }>(sql)) {
    const paths = tags.get(note_seq);
    if (paths) paths.push(path);
    else tags.set(note_seq, [path]);
  }
  return tags;
}

const tagsOf = (db: Db, seq: number) =>
  db.all<{ seq: number; path: string }>("SELECT tags.seq, path FROM note_tags JOIN tags ON tags.seq = tag_seq WHERE note_seq = ? ORDER BY note_tags.position", seq);

function addTags(db: Db, seq: number, tags: readonly string[]): void {
  tags.forEach((path, position) => {
    db.run("INSERT INTO tags (path) VALUES (?) ON CONFLICT DO NOTHING", path);
    db.run("INSERT INTO note_tags (note_seq, position, tag_seq) SELECT ?, ?, seq FROM tags WHERE path = ?", seq, position, path);
  });
}

/** Deletes those of these tags that no note has any more. Looking at only these keeps a save quick with thousands of tags. */
function dropUnused(db: Db, tags: readonly { seq: number }[]): void {
  for (const { seq } of tags) db.run("DELETE FROM tags WHERE seq = ?1 AND NOT EXISTS (SELECT 1 FROM note_tags WHERE tag_seq = ?1)", seq);
}
