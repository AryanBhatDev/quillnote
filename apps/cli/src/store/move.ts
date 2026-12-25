import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync, closeSync, constants, copyFileSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync,
} from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { QuillError } from "../errors.js";
import { newId, type Note } from "../note.js";
import { Db, failureOf } from "./driver.js";
import { insert, replace, stored } from "./notes.js";
import { restore } from "./trash.js";
import {
  connect, DB_FILE, explain, finishMove, JSON_FILE_0_2, kindOf, openLive, sha256, syncToDisk, transaction, upgrade,
} from "./open.js";
import { setAside } from "./search.js";
import { STEPS } from "./schema.js";

/**
 * Moving notes from 0.2 into the new database. The order is what keeps them safe:
 *
 * notes.db: copy it to its backup, build the new database from the copy under a
 * temporary name, compare every note, then rename the new one over the old.
 *
 * notes.json: build and compare the same way, rename the new database into
 * place, then rename notes.json to its backup. The database remembers which file
 * it was made from, so if it stops between the two, finishMove does the second.
 *
 * notes.json beside a new notes.db (after going back to 0.2 for a while): its
 * notes are added in one transaction. No note is ever removed, and where both
 * sides changed one, both are kept.
 *
 * notes.new.db is the name our instructions for going back to 0.2 give the new
 * database. When it's there, the new database starts as a copy of it, so notes
 * written before going back return too.
 *
 * Stopped anywhere, the folder still has everything, and running it again works.
 */
export interface Moved {
  /** How many notes the old files had. */
  total: number;
  files: Array<{ file: string; backup: string }>;
  /** Notes already here that 0.2 had changed since. */
  updated: number;
  /** Notes that needed a new id, because a different note has theirs. */
  renamed: Array<{ from: string; to: string }>;
  /** Names of fields in notes.json that notes don't have. */
  unknown: string[];
  /** The set-aside database whose notes were included, under the name it has now. */
  included?: string;
}

/** What the new database is called while someone is back on 0.2. */
export const ASIDE_FILE = "notes.new.db";

/** How often to start again when 0.2 saves a note meanwhile. */
const TRIES = 3;

/** The files in `dir` with notes from 0.2, and how many they have. Fails if one can't be read. Changes nothing. */
export function oldNotes(dir: string): { files: string[]; count: number } {
  try {
    const files = oldFiles(dir);
    let count = 0;
    for (const file of files) {
      if (basename(file) === JSON_FILE_0_2) count += parse(readFileSync(file), file).length;
      else count += withDb(connect(file, "write"), (db) => db.get<{ n: number }>("SELECT count(*) AS n FROM notes")!.n);
    }
    return { files, count };
  } catch (error) {
    throw explain(error, dir);
  }
}

/** Moves every note from 0.2 in `dir`, keeping the old files. Only call it once the user has agreed. */
export function moveNotes(dir: string): Moved {
  const moved: Moved = { total: 0, files: [], updated: 0, renamed: [], unknown: [] };
  try {
    alone(dir, () => {
      for (const name of readdirSync(dir)) if (TEMP.test(name)) rmSync(join(dir, name), { force: true });
      for (const file of oldFiles(dir)) {
        const once = basename(file) === JSON_FILE_0_2 ? moveJson : moveDb;
        let done = false;
        for (let n = 0; !done && n < TRIES; n++) done = once(dir, file, moved);
        if (!done) throw new QuillError(`Another program keeps changing ${file}.`, "Close quill everywhere else, then try again. Your notes are untouched.");
      }
    });
  } catch (error) {
    throw explain(error, dir);
  }
  return moved;
}

/** notes.db goes first, so that notes.json always has a new database to be added to. */
function oldFiles(dir: string): string[] {
  const files: string[] = [];
  const path = join(dir, DB_FILE);
  if (statSync(path, { throwIfNoEntry: false })?.size && withDb(connect(path, "write"), kindOf).from02) files.push(path);
  const json = join(dir, JSON_FILE_0_2);
  if (existsSync(json) && !finishMove(dir)) files.push(json);
  return files;
}

/** Both return false, having changed nothing, when 0.2 saved something meanwhile. */
function moveDb(dir: string, file: string, moved: Moved): boolean {
  // If notes.db is a link, the real file is the one to replace.
  const live = lstatSync(file).isSymbolicLink() ? realpathSync(file) : file;
  const old = connect(live, "write");
  let made: string | undefined;
  let temp: string | undefined;
  try {
    // 0.2 never used WAL, but its file can have been changed to it. Everything has to be in the one file.
    if (old.get<{ journal_mode: string }>("PRAGMA journal_mode")!.journal_mode === "wal") old.exec("PRAGMA journal_mode = DELETE");
    // Goes up when another program changes the file.
    const version = () => old.get<{ data_version: number }>("PRAGMA data_version")!.data_version;
    const before = version();
    const opened = identity(live);
    // `old` still sees the file it opened when a sync program has put another in its place, so look at both.
    const unchanged = () => identity(live) === opened && version() === before;
    const sum = sha256(live);
    let backup = backupName(live, (name) => sha256(name) === sum);
    if (!existsSync(backup)) {
      copy(live, backup, sum);
      made = backup;
    }
    if (!unchanged()) return false;

    const source: Source = { file, each: () => rowsOf(backup, file), unknown: new Set() };
    withDb(new Db(backup, "immutable"), (db) => {
      const { integrity_check: found } = db.get<{ integrity_check: string }>("PRAGMA integrity_check")!;
      if (found !== "ok") {
        throw new QuillError(`${file} is damaged, so its notes weren't moved: ${found.split("\n").at(-1)}.`, "Nothing was changed. Restore it from a backup, or save what you can with 0.2 first.");
      }
    });
    const built = build(dir, live, source, { sha: sum, backup: basename(backup), finished: true });
    temp = built.temp;

    if (!unchanged()) return false;
    // No one can write to the old file from here until it has been replaced. Opening it
    // again in this program would drop the lock, so nothing below may read it. Afterwards
    // SQLite refuses to write to a replaced file, so a 0.2 that has it open can't lose a note in it.
    old.exec("BEGIN EXCLUSIVE");
    if (!unchanged()) return false;
    clearBeside(live);
    renameSync(temp, live);
    made = temp = undefined;
    syncToDisk(dirname(live));
    add(moved, built.result, { file, backup });
    putAway(dir, built.aside, moved);
    return true;
  } finally {
    old.close();
    if (temp) rmSync(temp, { force: true });
    if (made) rmSync(made, { force: true });
  }
}

function moveJson(dir: string, file: string, moved: Moved): boolean {
  const live = join(dir, DB_FILE);
  const bytes = readFileSync(file);
  const sum = createHash("sha256").update(bytes).digest("hex");
  const notes = parse(bytes, file);
  const source: Source = { file, unknown: new Set(), each: () => notes.map((note, i) => check(note, i, file, source.unknown)) };
  const backup = backupName(file);
  const from = { sha: sum, backup: basename(backup), finished: false };
  let result: Merged;

  const db = openLive(dir, false);
  if (db) {
    try {
      result = mergeIn(db, () => {
        const merged = merge(db, source, from);
        compare(db, source, merged);
        if (sha256(file) !== sum) throw new Changed();
        return merged;
      });
    } catch (error) {
      if (error instanceof Changed) return false;
      throw error;
    } finally {
      db.close();
    }
  } else {
    const built = build(dir, live, source, from);
    try {
      if (sha256(file) !== sum) return false;
      // A sync program can have brought a notes.db here since.
      if (statSync(live, { throwIfNoEntry: false })?.size) return false;
      clearBeside(live);
      renameSync(built.temp, live);
      syncToDisk(dir);
    } finally {
      rmSync(built.temp, { force: true });
    }
    result = built.result;
    putAway(dir, built.aside, moved);
  }
  add(moved, result, { file, backup });
  // False means 0.2 has saved more since: those notes are added on the next try, beside these.
  return finishMove(dir);
}

class Changed extends Error {}

/** Changes when a file is written to or another takes its place. Doesn't open it, which could drop a lock. */
function identity(path: string): string {
  const { dev, ino, size, mtimeNs } = statSync(path, { bigint: true });
  return [dev, ino, size, mtimeNs].join(" ");
}

function add(moved: Moved, { total, updated, renamed, unknown }: Merged, file: Moved["files"][number]): void {
  moved.total += total;
  moved.updated += updated;
  moved.renamed.push(...renamed);
  moved.unknown = [...new Set([...moved.unknown, ...unknown])];
  moved.files.push(file);
}

interface Source {
  file: string;
  /** Every note in the file, in its order. Can be read more than once. */
  each(): Iterable<Note>;
  unknown: Set<string>;
}

interface From {
  sha: string;
  backup: string;
  finished: boolean;
}

interface Merged extends Pick<Moved, "total" | "updated" | "renamed"> {
  unknown: Set<string>;
  /** For each note in the source, the id it has now. Undefined for one that was already here, or older than what's here. */
  ids: Array<string | undefined>;
}

/** Makes a complete, compared, flushed database with the notes, under a temporary name beside `live`. */
function build(dir: string, live: string, source: Source, from: From): { temp: string; result: Merged; aside: string | undefined } {
  const temp = `${live}.${randomBytes(4).toString("hex")}.moving`;
  const count = (db: Db) => db.get<{ n: number }>("SELECT count(*) AS n FROM notes")!.n;
  try {
    // Notes someone made private stay private, also while they're being copied.
    const mask = process.umask(0o077);
    let aside: string | undefined;
    let db: Db;
    try {
      aside = copyAside(dir, temp);
      db = new Db(temp, "create");
    } finally {
      process.umask(mask);
    }
    chmodSync(temp, (statSync(source.file).mode & 0o777) | 0o600);
    let result: Merged;
    let before: number;
    try {
      // Nothing to protect until it's finished, so don't wait for the disk on the way.
      db.exec("PRAGMA synchronous = OFF; PRAGMA foreign_keys = ON;");
      upgrade(db, temp, STEPS);
      before = count(db);
      result = mergeIn(db, () => merge(db, source, from));
      db.exec("PRAGMA journal_mode = WAL");
    } finally {
      db.close();
    }
    // macOS keeps these when a database closes. The comparison below only reads the
    // file itself, so it would fail if anything were still in the -wal.
    for (const end of ["-wal", "-shm"]) rmSync(temp + end, { force: true });
    withDb(new Db(temp, "immutable"), (written) => {
      compare(written, source, result);
      const added = result.ids.filter((id) => id !== undefined).length - result.updated;
      if (count(written) !== before + added) throw different(source.file);
    });
    syncToDisk(temp);
    return { temp, result, aside };
  } catch (error) {
    for (const end of ["", "-wal", "-shm", "-journal"]) rmSync(temp + end, { force: true });
    throw error;
  }
}

/** Copies to `temp` the set-aside database, if there is one. */
function copyAside(dir: string, temp: string): string | undefined {
  const aside = join(dir, ASIDE_FILE);
  if (!statSync(aside, { throwIfNoEntry: false })?.size) return undefined;
  try {
    return withDb(connect(aside, "write"), (db) => {
      const { ours, version } = kindOf(db);
      if (!ours) return undefined;
      if (version > STEPS.at(-1)!.version) throw new QuillError(`${aside} was written by a newer version of quill.`, "Update quill with npm install -g quillnote.");
      db.run("VACUUM INTO ?", temp);
      return aside;
    });
  } catch (error) {
    if (failureOf(error) !== "damaged") throw error;
    throw new QuillError(`${aside} has notes from before you went back to 0.2, but it's damaged.`, "Nothing was changed. Restore it from a backup, or move it to another folder to go on without it.");
  }
}

/** Renames the set-aside database once its notes are in the new one, so the name is free for next time. */
function putAway(dir: string, aside: string | undefined, moved: Moved): void {
  if (!aside) return;
  moved.included = free(`${aside}.old`);
  renameSync(aside, moved.included);
  for (const end of ["-wal", "-shm"]) if (existsSync(aside + end)) renameSync(aside + end, moved.included + end);
  syncToDisk(dir);
}

/** Runs `work` in a transaction. If the search index is damaged, the notes go in without it, and the next search makes it again. */
function mergeIn<T>(db: Db, work: () => T): T {
  try {
    return transaction(db, work);
  } catch (error) {
    if (failureOf(error) !== "damaged") throw error;
    transaction(db, () => setAside(db));
    return transaction(db, work);
  }
}

/** Adds the source's notes to `db`. Call it in a transaction, then compare(). */
function merge(db: Db, source: Source, from: From): Merged {
  const { seq: move } = db.get<{ seq: number }>(
    "INSERT INTO moves (sha256, backup, finished) VALUES (?, ?, ?) RETURNING seq", from.sha, from.backup, from.finished ? 1 : 0,
  )!;
  const result: Merged = { total: 0, updated: 0, renamed: [], unknown: source.unknown, ids: [] };
  const seenIn = (id: string, digest: string) =>
    db.get<{ move_seq: number }>("SELECT move_seq FROM moved_notes WHERE id = ? AND digest = ?", id, digest)?.move_seq;
  const used = new Set<string>();
  const known = new Set<string>();

  for (const note of source.each()) {
    const digest = digestOf(note);
    const seen = seenIn(note.id, digest);
    // The same text came in with an earlier move, so 0.2 hasn't changed this note since.
    const unchanged = seen !== undefined && seen !== move;
    const existing = stored(db, note.id);
    let id: string | undefined = note.id;

    if (!existing) insert(db, note, known);
    else if (unchanged || (!used.has(note.id) && digestOf(existing.note) === digest)) id = undefined;
    else if (
      // Not changed here since it was moved, and 0.2 has a later version of the same note.
      !used.has(note.id) && seenIn(note.id, digestOf(existing.note)) !== undefined &&
      existing.note.createdAt === note.createdAt && note.updatedAt > existing.note.updatedAt
    ) {
      replace(db, existing.seq, note);
      // Someone who edited it in 0.2 wants it, also if it was put in Trash here.
      restore(db, [note.id]);
      result.updated++;
    } else {
      id = newId({ has: (taken) => stored(db, taken) !== undefined });
      insert(db, { ...note, id }, known);
      result.renamed.push({ from: note.id, to: id });
    }
    if (seen === undefined) db.run("INSERT INTO moved_notes (id, digest, move_seq) VALUES (?, ?, ?)", note.id, digest, move);
    used.add(note.id);
    result.ids.push(id);
    result.total++;
  }
  return result;
}

/** Reads the source again and fails unless every note is stored exactly as it is there. */
function compare(db: Db, source: Source, { ids, total }: Merged): void {
  let n = 0;
  for (const note of source.each()) {
    const id = ids[n++];
    if (id === undefined) continue;
    const now = stored(db, id)?.note;
    if (!now || digestOf(now) !== digestOf(note)) throw different(source.file);
  }
  if (n !== total) throw different(source.file);
}

const different = (file: string) =>
  new QuillError(`The moved notes didn't match ${file}, so nothing was changed.`, "Your notes are as they were. Please report this at https://github.com/AryanBhatDev/quillnote/issues.");

/** Everything about a note but its id. */
const digestOf = ({ title, body, tags, createdAt, updatedAt }: Note) =>
  createHash("sha256").update(JSON.stringify([title, body, tags, createdAt, updatedAt])).digest("hex");

/** The notes in a 0.2 notes.json, not yet checked one by one. The file is one JSON value, so all of it is in memory. */
function parse(bytes: Buffer, file: string): unknown[] {
  let data: unknown;
  try {
    data = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new QuillError(`${file} isn't valid JSON, so its notes can't be moved.`, "Nothing was changed. Fix the file by hand or restore it from a backup, then try again.");
  }
  const { version, notes } = (data ?? {}) as { version?: unknown; notes?: unknown };
  if (!Array.isArray(notes)) {
    throw new QuillError(`${file} doesn't look like a quill notes file.`, 'It should hold { "version": 1, "notes": [...] }. Fix it by hand or restore it from a backup.');
  }
  if (typeof version === "number" && version > 1) {
    throw new QuillError(`${file} was written by a newer version of quill.`, "Update quill with npm install -g quillnote.");
  }
  return notes;
}

/** One row at a time from a copy of a 0.2 notes.db, in the order they were written. */
function* rowsOf(copy: string, file: string): Generator<Note> {
  const db = new Db(copy, "immutable");
  try {
    let n = 0;
    const rows = db.each<Record<string, unknown>>("SELECT id, title, body, tags, created_at AS createdAt, updated_at AS updatedAt FROM notes ORDER BY rowid");
    for (const row of rows) {
      let tags: unknown;
      try {
        tags = JSON.parse(String(row.tags));
      } catch {
        // check() says which note it is.
      }
      yield check({ ...row, tags }, n++, file, new Set());
    }
  } finally {
    db.close();
  }
}

const TEXTS = ["id", "title", "body", "createdAt", "updatedAt"] as const;

/** Fails, naming the note, rather than guess what a broken one should have been. */
function check(value: unknown, index: number, file: string, unknown: Set<string>): Note {
  const note = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const name = typeof note.title === "string" && note.title ? `Note ${index + 1} ("${note.title.slice(0, 40)}")` : `Note ${index + 1}`;
  const fail = (problem: string): never => {
    throw new QuillError(`${name} in ${file} ${problem}, so no notes were moved.`, "Nothing was changed. Fix that note, then try again.");
  };
  const text = (value: unknown, field: string): string => {
    if (typeof value !== "string") return fail(`has no text for "${field}"`);
    // Half of a two-part character, which a database can't hold.
    if (/\p{Surrogate}/u.test(value)) return fail(`has a broken character in "${field}"`);
    return value;
  };
  for (const key of Object.keys(note)) if (key !== "tags" && !(TEXTS as readonly string[]).includes(key)) unknown.add(key);
  if (!Array.isArray(note.tags)) return fail('has no list of "tags"');
  const [id, title, body, createdAt, updatedAt] = TEXTS.map((field) => text(note[field], field)) as [string, string, string, string, string];
  return { id, title, body, tags: note.tags.map((tag) => text(tag, "tags")), createdAt, updatedAt };
}

/** notes.0.2-backup.json, or notes.0.2-backup.2.json and so on while the name is taken by a file that isn't `same`. */
function backupName(file: string, same: (name: string) => boolean = () => false): string {
  const extension = extname(file);
  const base = `${file.slice(0, file.length - extension.length)}.0.2-backup`;
  let name = base + extension;
  for (let n = 2; existsSync(name) && !same(name); n++) name = `${base}.${n}${extension}`;
  return name;
}

/**
 * Takes away files left by another notes.db that was here before. SQLite would
 * add what's in them to the new one. Any that aren't empty are kept, renamed.
 */
function clearBeside(live: string): void {
  rmSync(`${live}-shm`, { force: true });
  for (const path of [`${live}-wal`, `${live}-journal`]) {
    const size = statSync(path, { throwIfNoEntry: false })?.size;
    if (size) renameSync(path, free(`${path}.old`));
    else rmSync(path, { force: true });
  }
}

function free(path: string): string {
  let name = path;
  for (let n = 2; existsSync(name); n++) name = `${path}.${n}`;
  return name;
}

/** Copies `from` so that `to` only ever exists complete, with the SHA-256 `sum`. */
function copy(from: string, to: string, sum: string): void {
  const temp = `${to}.${randomBytes(4).toString("hex")}.moving`;
  try {
    copyFileSync(from, temp, constants.COPYFILE_FICLONE);
    // Copies of a read-only file are read-only too, which is fine for a backup.
    syncToDisk(temp);
    if (sha256(temp) !== sum) throw new QuillError(`${from} changed while it was being copied.`, "Nothing was moved. Close quill everywhere else, then try again.");
    renameSync(temp, to);
    syncToDisk(dirname(to));
  } finally {
    rmSync(temp, { force: true });
  }
}

/** Left by a move that was killed. */
const TEMP = /^notes\.(db|0\.2-backup.*)\.[0-9a-f]{8}\.moving(-wal|-shm|-journal)?$/;

/**
 * Runs `work` while no other program is moving the notes in `dir`. The lock is
 * SQLite's on an empty file, so it's gone as soon as a killed program is.
 */
function alone(dir: string, work: () => void): void {
  const path = join(dir, ".notes.moving");
  for (;;) {
    closeSync(openSync(path, "a"));
    const file = statSync(path, { throwIfNoEntry: false })?.ino;
    const lock = new Db(path, "create");
    try {
      try {
        lock.exec("PRAGMA busy_timeout = 30000; PRAGMA journal_mode = MEMORY; BEGIN EXCLUSIVE");
      } catch (error) {
        // macOS says this when whoever had the lock before has deleted the file.
        if (failureOf(error) === "io" && statSync(path, { throwIfNoEntry: false })?.ino !== file) continue;
        if (failureOf(error) !== "busy") throw error;
        throw new QuillError(`Another program is moving the notes in ${dir}.`, "Wait for it to finish, then try again.");
      }
      // Whoever had the lock before has deleted the file, and someone else may have made a new one.
      if (file === undefined || statSync(path, { throwIfNoEntry: false })?.ino !== file) continue;
      try {
        work();
      } finally {
        rmSync(path, { force: true });
      }
      return;
    } finally {
      lock.close();
    }
  }
}

function withDb<T>(db: Db, work: (db: Db) => T): T {
  try {
    return work(db);
  } finally {
    db.close();
  }
}
