// PROTOTYPE, throwaway (#33). The spec's storage plan, just far enough to time it: SQLite, FTS5 kept in the same
// transaction, bodies read on demand, only the rows on screen read for the list.
import { Database } from "bun:sqlite";

export interface Row {
  id: string;
  title: string;
  updated: string;
}

/** Past this many matches, ranking costs more than it tells: show title matches, then the newest. */
export const RANK_CAP = 500;
const PREVIEW_CHARS = 8_000;
const LIMIT = 200;

export function importNotes(from: string, to: string): void {
  const db = new Database(to, { create: true });
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`
    CREATE TABLE notes (rowid INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, title TEXT NOT NULL, tags TEXT NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, body TEXT NOT NULL);
    CREATE INDEX notes_recent ON notes (updated_at DESC, id, title);
    CREATE VIRTUAL TABLE notes_fts USING fts5(title, body, content='notes', content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2', prefix='1 2 3');
    CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
      INSERT INTO notes_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body); END;
    CREATE TRIGGER notes_au AFTER UPDATE OF title, body ON notes BEGIN
      INSERT INTO notes_fts(notes_fts, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
      INSERT INTO notes_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body); END;
  `);
  db.exec(`ATTACH '${from.replaceAll("'", "''")}' AS old`);
  // Oldest first, so a higher rowid means a newer note.
  db.exec(`INSERT INTO notes (id, title, tags, created_at, updated_at, body)
    SELECT id, title, tags, created_at, updated_at, body FROM old.notes ORDER BY updated_at`);
  db.exec("DETACH old");
  db.exec("INSERT INTO notes_fts(notes_fts) VALUES ('optimize'); PRAGMA optimize; PRAGMA wal_checkpoint(TRUNCATE);");
  db.close();
}

export type Db = ReturnType<typeof openDb>;

export function openDb(path: string) {
  const db = new Database(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA mmap_size = 0; PRAGMA cache_size = -8000");
  const page = db.query<Row, [number, number]>("SELECT id, title, updated_at AS updated FROM notes ORDER BY updated_at DESC LIMIT ? OFFSET ?");
  const preview = db.query<{ body: string }, [string]>(`SELECT substr(body, 1, ${PREVIEW_CHARS}) AS body FROM notes WHERE id = ?`);
  const body = db.query<{ body: string }, [string]>("SELECT body FROM notes WHERE id = ?");
  const some = db.query<{ n: number }, [string]>(`SELECT count(*) AS n FROM (SELECT rowid FROM notes_fts WHERE notes_fts MATCH ? LIMIT ${RANK_CAP})`);
  const ranked = db.query<Row, [string]>(
    `SELECT n.id, n.title, n.updated_at AS updated FROM
      (SELECT rowid FROM notes_fts WHERE notes_fts MATCH ? ORDER BY rank LIMIT ${LIMIT}) f JOIN notes n ON n.rowid = f.rowid`,
  );
  const newest = db.query<Row, [string]>(
    `SELECT n.id, n.title, n.updated_at AS updated FROM
      (SELECT rowid FROM notes_fts WHERE notes_fts MATCH ? ORDER BY rowid DESC LIMIT ${LIMIT}) f JOIN notes n ON n.rowid = f.rowid`,
  );
  const save = db.query("UPDATE notes SET body = ? WHERE id = ?");
  return {
    count: () => db.query<{ n: number }, []>("SELECT count(*) AS n FROM notes").get()!.n,
    page: (offset: number, rows: number) => page.all(rows, offset),
    preview: (id: string) => preview.get(id)?.body ?? "",
    body: (id: string) => body.get(id)?.body ?? "",
    rankAll: (text: string) => ranked.all(match(text)),
    search(text: string): Row[] {
      const query = match(text);
      if (!query) return [];
      if (some.get(query)!.n < RANK_CAP) return ranked.all(query);
      const titles = newest.all(`title : (${query})`);
      if (titles.length >= LIMIT) return titles;
      const seen = new Set(titles.map((row) => row.id));
      return [...titles, ...newest.all(query).filter((row) => !seen.has(row.id))].slice(0, LIMIT);
    },
    titles: () => db.query<Row, []>("SELECT id, title, updated_at AS updated FROM notes ORDER BY updated_at DESC").all(),
    save: (id: string, text: string) => void save.run(text, id),
    close: () => db.close(),
  };
}

/** Every word typed must appear; each may be the start of a longer one. */
function match(text: string): string {
  return (text.match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).map((word) => `"${word}"*`).join(" AND ");
}

/** Letters in order, anywhere in the title. Runs next to the body search to see whether both fit in the limit. */
export function fuzzyTitles(titles: readonly Row[], text: string, limit: number): Row[] {
  const letters = text.toLowerCase().replace(/\s+/g, "");
  if (!letters) return [];
  const found: { row: Row; spread: number }[] = [];
  for (const row of titles) {
    const title = row.title.toLowerCase();
    let at = -1;
    let first = -1;
    let matched = true;
    for (let i = 0; i < letters.length; i++) {
      at = title.indexOf(letters[i]!, at + 1);
      if (at < 0) {
        matched = false;
        break;
      }
      if (i === 0) first = at;
    }
    if (matched) found.push({ row, spread: at - first });
  }
  return found.sort((a, b) => a.spread - b.spread).slice(0, limit).map((hit) => hit.row);
}
