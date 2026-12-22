import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statfsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Format, isPermissionError } from "../config.js";
import { QuillError } from "../errors.js";
import { Db, failureOf } from "./driver.js";
import { APPLICATION_ID, STEPS, type Step } from "./schema.js";

export const DB_FILE = "notes.db";
const JSON_FILE_0_2 = "notes.json";

/**
 * The format the config file should name for `dir`: "json" only while the folder
 * has a notes.json from 0.2, so going back to 0.2 still finds those notes.
 */
export function formatIn(dir: string, saved?: Format): Format {
  if (!existsSync(join(dir, JSON_FILE_0_2))) return "sqlite";
  // With both files, 0.2 used the one its config named.
  return existsSync(join(dir, DB_FILE)) ? (saved ?? "json") : "json";
}

/** How large the -wal file gets before its contents are moved into the database. SQLite's own default is about this. */
const LARGE_WAL = 4_000_000;

/** How long a write waits for another program's write to finish. */
const WAIT_MS = 5_000;

/**
 * Opens the notes database in `dir`, or returns undefined when there isn't one.
 * `create` makes it (and the folder). An older database is copied, then
 * upgraded. A folder still holding 0.2 notes is refused and left as it is.
 */
export function openDatabase(dir: string, create: boolean, steps: readonly Step[] = STEPS): Db | undefined {
  const path = join(dir, DB_FILE);
  if (existsSync(join(dir, JSON_FILE_0_2))) throw notMoved(join(dir, JSON_FILE_0_2));
  // An empty file is what a program stopped before its first write leaves.
  const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0;
  if (size === 0 && !create) return undefined;
  let db: Db | undefined;
  try {
    if (create) mkdirSync(dir, { recursive: true });
    db = connect(path, size === 0 ? "create" : "write");
    prepare(db, path, steps);
    return db;
  } catch (error) {
    db?.close();
    throw explain(error, dir);
  }
}

/** A connection that can write or, where the disk doesn't allow it, one that can only read. */
function connect(path: string, mode: "create" | "write"): Db {
  try {
    const db = new Db(path, mode);
    try {
      // Checkpoints only happen in checkpointIfLarge, never by themselves. With a size limit
      // of 0 the -wal file is cut to what's in use, so its size says how much is waiting.
      db.exec(`PRAGMA busy_timeout = ${WAIT_MS}; PRAGMA wal_autocheckpoint = 0; PRAGMA journal_size_limit = 0;`);
      db.get("SELECT count(*) FROM sqlite_schema");
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  } catch (error) {
    const failure = failureOf(error);
    if (mode === "create" || !(failure === "not-writable" || (failure === "io" && isFull(dirname(path))))) throw error;
    // In a read-only folder, or on a full disk, SQLite can't make the files WAL shares between programs.
    // With no -wal beside it the database file is complete, and nothing can change it.
    const wal = statSync(`${path}-wal`, { throwIfNoEntry: false })?.size ?? 0;
    return new Db(path, wal > 0 ? "read" : "immutable");
  }
}

const versionOf = (db: Db) => db.get<{ user_version: number }>("PRAGMA user_version")!.user_version;

function prepare(db: Db, path: string, steps: readonly Step[]): void {
  const newest = steps.at(-1)!.version;
  // Read together, because another program may be making the tables right now.
  db.exec("BEGIN");
  const version = versionOf(db);
  const ours = db.get<{ application_id: number }>("PRAGMA application_id")!.application_id === APPLICATION_ID;
  const tables = db.get<{ any: number; notes: number }>("SELECT count(*) AS any, count(*) FILTER (WHERE name = 'notes') AS notes FROM sqlite_schema")!;
  db.exec("COMMIT");
  if (!ours) {
    // 0.2 set version 1, but also read a table without one.
    if (tables.notes > 0 && version <= 1) throw notMoved(path);
    if (version > 0 || tables.any > 0) {
      throw new QuillError(`${path} wasn't made by quill.`, "Move it away, or pick another folder with quill config --dir <folder>.");
    }
  }
  if (version > newest) throw newer(path);
  // WAL lets the app and the command line read while the other writes. FULL makes a
  // saved note survive a power cut, not only a crash of quill.
  if (!ours) useWal(db);
  else if (db.get<{ journal_mode: string }>("PRAGMA journal_mode")!.journal_mode === "delete") {
    // A copy from before an upgrade, put back: copies aren't in WAL mode.
    try {
      db.exec("PRAGMA journal_mode = WAL");
    } catch {
      // Read-only, or in use. The notes can still be read, and the next program tries again.
    }
  }
  db.exec("PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;");
  if (version < newest) upgrade(db, path, steps);
}

const newer = (path: string) =>
  new QuillError(`${path} was written by a newer version of quill.`, "Update quill with npm install -g quillnote.");

/**
 * Refuses to write if a newer quill has upgraded the tables since `db` was opened:
 * this version doesn't know what else a save must now change. Call it in the transaction.
 */
export function checkVersion(db: Db, dir: string): void {
  if (versionOf(db) > STEPS.at(-1)!.version) throw newer(join(dir, DB_FILE));
}

/** SQLite doesn't wait for a lock when two programs switch a new file to WAL at once, so try again until it's done. */
function useWal(db: Db): void {
  for (const end = Date.now() + WAIT_MS; ; ) {
    try {
      db.exec("PRAGMA journal_mode = WAL");
      return;
    } catch (error) {
      if (failureOf(error) !== "busy" || Date.now() > end) throw error;
      Bun.sleepSync(5);
    }
  }
}

/** Runs the missing steps in one transaction, so stopping at any point leaves the old version. */
function upgrade(db: Db, path: string, steps: readonly Step[]): void {
  transaction(db, () => {
    // Read again now that no one else can write: another quill may have just done it.
    const from = versionOf(db);
    const missing = steps.filter((step) => step.version > from);
    if (missing.length === 0) return;
    if (from > 0) copyBefore(path, from);
    for (const step of missing) db.exec(step.sql);
    db.exec(`PRAGMA application_id = ${APPLICATION_ID}; PRAGMA user_version = ${missing.at(-1)!.version};`);
  });
}

/**
 * Copies the database to notes.db.v<version>.bak. The upgrade holds the write
 * lock meanwhile, so the copy is exactly what gets upgraded.
 */
function copyBefore(path: string, version: number): void {
  // Unfinished copies from an upgrade that was killed. No one else can be making one now.
  const unfinished = /\.v\d+\.bak(\.\d+)?\.[0-9a-f]{8}\.tmp(-journal)?$/;
  for (const name of readdirSync(dirname(path))) {
    if (name.startsWith(DB_FILE) && unfinished.test(name)) rmSync(join(dirname(path), name), { force: true });
  }
  let copy = `${path}.v${version}.bak`;
  for (let n = 2; existsSync(copy); n++) copy = `${path}.v${version}.bak.${n}`;
  const temp = `${copy}.${randomBytes(4).toString("hex")}.tmp`;
  const reader = new Db(path, "read");
  try {
    reader.run("VACUUM INTO ?", temp);
    renameSync(temp, copy);
  } finally {
    reader.close();
    rmSync(temp, { force: true });
  }
}

/** Runs `work` in a transaction that takes the write lock first, so what it reads can't change before it writes. */
export function transaction<T>(db: Db, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // A full disk makes SQLite roll back by itself.
    }
    throw error;
  }
}

/**
 * Moves what's in the -wal file into the database once there's a lot of it. Call it after a commit.
 *
 * SQLite before 3.51.3 can damage the database when one program commits just as
 * another starts a checkpoint (sqlite.org/wal.html#walresetbug), and macOS has
 * such versions. So the checkpoint runs on a second connection while this one
 * holds the write lock, which means nothing can be committed during it.
 * SQLite's own checkpoint when a connection closes is safe: it only happens
 * when no other connection is open.
 * Bun's, when a program ends without closing, isn't, so driver.ts closes them first.
 */
export function checkpointIfLarge(db: Db, dir: string): void {
  const path = join(dir, DB_FILE);
  if ((statSync(`${path}-wal`, { throwIfNoEntry: false })?.size ?? 0) < LARGE_WAL) return;
  let second: Db | undefined;
  try {
    second = connect(path, "write");
    // If another program is writing, its own save does this.
    db.exec("PRAGMA busy_timeout = 0");
    transaction(db, () => second!.get("PRAGMA wal_checkpoint(PASSIVE)"));
  } catch {
    // The note is already saved, in the -wal file. The next save tries again.
  } finally {
    db.exec(`PRAGMA busy_timeout = ${WAIT_MS}`);
    second?.close();
  }
}

function notMoved(file: string): QuillError {
  return new QuillError(
    `${file} has notes from Quillnote 0.2, which this version can't open yet.`,
    "Nothing was changed. Keep using them with npm install -g quillnote@0.2.",
  );
}

/** Whether the disk has no room for the 32 KB SQLite needs beside the database. */
function isFull(dir: string): boolean {
  try {
    const { bavail, bsize } = statfsSync(dir);
    return bavail * bsize < 32_768;
  } catch {
    return false;
  }
}

/** Turns a storage failure into something the user can act on; anything else is returned as it is. */
export function explain(error: unknown, dir: string): unknown {
  const path = join(dir, DB_FILE);
  let failure = failureOf(error);
  // With no room for the small file beside the database that programs share, macOS says it
  // can't open the database, and Linux that reading or writing failed.
  if ((failure === "not-writable" || failure === "io") && isFull(dir)) failure = "full";
  if (failure === "not-writable" || isPermissionError(error)) {
    return new QuillError(`Can't write to ${dir}.`, "Pick a folder you can write to with quill config --dir <folder>, or fix its permissions.");
  }
  if (failure === "full" || (error as NodeJS.ErrnoException).code === "ENOSPC") {
    return new QuillError(`The disk with ${dirname(path)} is full, so nothing was saved.`, "Free some space, then try again. Your other notes are safe.");
  }
  if (failure === "damaged") {
    return new QuillError(`${path} isn't a readable SQLite database.`, "Restore it from a backup, or move it away to start fresh.");
  }
  if (failure === "busy") {
    return new QuillError(`Another program is still writing to ${path}.`, "Nothing was saved. Try again in a moment.");
  }
  return error;
}
