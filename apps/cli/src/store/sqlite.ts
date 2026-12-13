import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { SQLITE_FILE } from "../config.js";
import { QuillError } from "../errors.js";
import { createNote, type NewNote, type Note, type NoteChanges, updateNote } from "../note.js";
import type { Store } from "./store.js";

/** Bumped (with a migration step in `open`) whenever the table changes. Stored as `PRAGMA user_version`. */
const VERSION = 1;

interface Row {
  id: string;
  title: string;
  body: string;
  tags: string;
  created_at: string;
  updated_at: string;
}

const toNote = (row: Row): Note => ({
  id: row.id,
  title: row.title,
  body: row.body,
  tags: JSON.parse(row.tags) as string[],
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/**
 * One `notes.db` in `dir`, using the built-in `node:sqlite` (no native build).
 * A `notes` table with tags as JSON text. Every change runs in a transaction,
 * so a crash mid-write leaves the previous notes intact.
 */
export function sqliteStore(dir: string, now: () => Date = () => new Date()): Store {
  const path = join(dir, SQLITE_FILE);

  const corrupt = () =>
    new QuillError(`${path} isn't a readable SQLite database.`, "Restore it from a backup, or move it away to start fresh.");

  /** Opens the database, creating it (and the folder) only when `create` is set. Undefined when there's no file yet. */
  async function open(create: boolean): Promise<DatabaseSync | undefined> {
    if (!create && !existsSync(path)) return undefined;
    // Imported lazily so JSON users never load node:sqlite (bin.ts silences its experimental warning).
    const { DatabaseSync } = await import("node:sqlite");
    let db: DatabaseSync;
    try {
      if (create) await mkdir(dir, { recursive: true });
      db = new DatabaseSync(path);
    } catch (error) {
      throw cantWrite(error, dir);
    }
    try {
      const { user_version: version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
      if (version > VERSION) {
        throw new QuillError(`${path} was written by a newer version of quill.`, "Update quill with npm install -g quillnote.");
      }
      if (version === 0) {
        if (!create && !hasNotesTable(db)) {
          // A file nothing has written to yet reads as no notes; leave it untouched.
          db.close();
          return undefined;
        }
        db.exec(`
          CREATE TABLE IF NOT EXISTS notes (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            tags TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          PRAGMA user_version = ${VERSION};
        `);
      }
      return db;
    } catch (error) {
      db.close();
      if (error instanceof QuillError) throw error;
      if (isNotADatabase(error)) throw corrupt();
      throw cantWrite(error, dir);
    }
  }

  async function withDb<T>(create: boolean, empty: T, work: (db: DatabaseSync) => T): Promise<T> {
    const db = await open(create);
    if (!db) return empty;
    try {
      return work(db);
    } catch (error) {
      if (error instanceof QuillError) throw error;
      if (isNotADatabase(error)) throw corrupt();
      throw cantWrite(error, dir);
    } finally {
      db.close();
    }
  }

  const all = (db: DatabaseSync) =>
    (db.prepare("SELECT * FROM notes ORDER BY updated_at DESC, rowid ASC").all() as unknown as Row[]).map(toNote);

  function insert(db: DatabaseSync, notes: readonly Note[]) {
    const statement = db.prepare(
      "INSERT INTO notes (id, title, body, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    transaction(db, () => {
      for (const n of notes) statement.run(n.id, n.title, n.body, JSON.stringify(n.tags), n.createdAt, n.updatedAt);
    });
  }

  return {
    list: () => withDb(false, [], all),

    create: (input: NewNote) =>
      withDb(true, undefined as never, (db) => {
        const taken = new Set((db.prepare("SELECT id FROM notes").all() as unknown as { id: string }[]).map((r) => r.id));
        const note = createNote(input, taken, now());
        insert(db, [note]);
        return note;
      }),

    update: (id: string, changes: NoteChanges) =>
      withDb(false, undefined, (db) => {
        const row = db.prepare("SELECT * FROM notes WHERE id = ?").get(id) as Row | undefined;
        if (!row) return undefined;
        const saved = updateNote(toNote(row), changes, now());
        db.prepare("UPDATE notes SET title = ?, body = ?, tags = ?, updated_at = ? WHERE id = ?").run(
          saved.title,
          saved.body,
          JSON.stringify(saved.tags),
          saved.updatedAt,
          id,
        );
        return saved;
      }),

    remove: (id: string) =>
      withDb(false, false, (db) => Number(db.prepare("DELETE FROM notes WHERE id = ?").run(id).changes) > 0),

    import: (notes: readonly Note[]) => withDb(true, undefined, (db) => insert(db, notes)),
  };
}

function hasNotesTable(db: DatabaseSync): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'notes'").get() !== undefined;
}

function transaction(db: DatabaseSync, work: () => void): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    work();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** SQLITE_NOTADB (26) / SQLITE_CORRUPT (11): the file isn't a database we can read. */
function isNotADatabase(error: unknown): boolean {
  const errcode = (error as { errcode?: number }).errcode;
  return errcode === 26 || errcode === 11;
}

/** Read-only folder or file (SQLITE_READONLY 8, SQLITE_CANTOPEN 14, or an fs permission error) → two-line error. */
function cantWrite(error: unknown, dir: string): unknown {
  const errcode = (error as { errcode?: number }).errcode;
  const code = (error as NodeJS.ErrnoException).code ?? "";
  if (errcode === 8 || errcode === 14 || ["EACCES", "EPERM", "EROFS"].includes(code)) {
    return new QuillError(
      `Can't write to ${dir}.`,
      "Pick a folder you can write to with quill config --dir <folder>, or fix its permissions.",
    );
  }
  return error;
}
