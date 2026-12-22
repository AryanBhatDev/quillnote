import { randomInt } from "node:crypto";
import { QuillError } from "../errors.js";
import { characters } from "../note.js";
import { truncate } from "../ui/format.js";
import type { Db } from "./driver.js";

/** A notebook, in the order and at the depth it's shown. */
export interface Notebook {
  seq: number;
  name: string;
  /** Its name after those of the notebooks it's inside: `Work/API`. A name can't contain a slash. */
  path: string;
  /** How many notebooks it's inside. */
  depth: number;
  /** How many notes are in it and in the notebooks inside it, without archived ones. */
  notes: number;
}

/** What moves up when a notebook is deleted: archived notes count too, and only what is directly in it. */
export interface NotebookContents {
  notes: number;
  notebooks: number;
}

export interface NotebookRemoved extends NotebookContents {
  /** The path everything moved to; null is outside every notebook. */
  to: string | null;
  /** Notebooks whose name was taken there. */
  renamed: { from: string; to: string }[];
}

export const MAX_NOTEBOOK_LENGTH = 100;

interface Row {
  seq: number;
  parent_seq: number | null;
  name: string;
}

export const NOTEBOOK_QUERIES = {
  all: "SELECT seq, parent_seq, name FROM notebooks ORDER BY position, name COLLATE NOCASE, name",
  counts: "SELECT notebook_seq AS seq, count(*) AS notes FROM notes WHERE trashed_at IS NULL AND archived_at IS NULL AND notebook_seq IS NOT NULL GROUP BY notebook_seq",
  // coalesce(parent_seq, 0) is what notebooks_by_name indexes. UNION, not UNION ALL, ends even on a damaged file with a loop.
  inside: "WITH RECURSIVE inside (seq) AS (VALUES (?) UNION SELECT notebooks.seq FROM inside JOIN notebooks ON coalesce(parent_seq, 0) = inside.seq) SELECT seq FROM inside",
} as const;

/** Every notebook, each followed by the ones inside it. */
export function readNotebooks(db: Db): Notebook[] {
  const rows = db.all<Row>(NOTEBOOK_QUERIES.all);
  if (!rows.length) return [];
  const counts = new Map(db.all<{ seq: number; notes: number }>(NOTEBOOK_QUERIES.counts).map(({ seq, notes }) => [seq, notes]));
  return tree(rows).map((notebook, i, all) => {
    let notes = counts.get(notebook.seq) ?? 0;
    for (let j = i + 1; all[j] && all[j]!.depth > notebook.depth; j++) notes += counts.get(all[j]!.seq) ?? 0;
    return { ...notebook, notes };
  });
}

/** Each notebook's path, by its key. */
export const readPaths = (db: Db) => new Map(tree(db.all<Row>(NOTEBOOK_QUERIES.all)).map(({ seq, path }) => [seq, { seq, path }]));

function tree(rows: readonly Row[]): Omit<Notebook, "notes">[] {
  const children = new Map<number | null, Row[]>();
  for (const row of rows) {
    const list = children.get(row.parent_seq);
    if (list) list.push(row);
    else children.set(row.parent_seq, [row]);
  }
  const shown = new Map<number, Omit<Notebook, "notes">>();
  const show = (roots: readonly Row[]) => {
    const waiting = roots.map((row) => ({ row, path: row.name, depth: 0 })).reverse();
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      const { row, path, depth } = next;
      if (shown.has(row.seq)) continue;
      shown.set(row.seq, { seq: row.seq, name: row.name, path, depth });
      const inside = children.get(row.seq) ?? [];
      for (let i = inside.length - 1; i >= 0; i--) waiting.push({ row: inside[i]!, path: `${path}/${inside[i]!.name}`, depth: depth + 1 });
    }
  };
  show(children.get(null) ?? []);
  // Only a damaged file has notebooks that nothing leads to. Showing them at the top keeps their notes reachable.
  if (shown.size < rows.length) for (const row of rows) if (!shown.has(row.seq)) show([row]);
  return [...shown.values()];
}

// Everything below changes notebooks. Call it in a transaction: it takes the write
// lock first, so no other program can change the notebooks between a check and its write.

export function createNotebook(db: Db, name: string, parent: number | null): number {
  if (parent !== null) requireNotebook(db, parent);
  const checked = checkName(name);
  requireFree(db, checked, parent);
  // At random, because SQLite would give a deleted notebook's number to the next one,
  // and a program that hasn't noticed would put its notes there.
  const seq = randomInt(1, 2 ** 47);
  db.run("INSERT INTO notebooks (seq, parent_seq, name, created_at) VALUES (?, ?, ?, ?)", seq, parent, checked, new Date().toISOString());
  return seq;
}

export function renameNotebook(db: Db, seq: number, name: string): void {
  const { parent_seq } = requireNotebook(db, seq);
  const checked = checkName(name);
  requireFree(db, checked, parent_seq, seq);
  db.run("UPDATE notebooks SET name = ? WHERE seq = ?", checked, seq);
}

export function moveNotebook(db: Db, seq: number, parent: number | null): void {
  const { name } = requireNotebook(db, seq);
  if (parent !== null) {
    requireNotebook(db, parent);
    if (db.all<{ seq: number }>(NOTEBOOK_QUERIES.inside, seq).some((inside) => inside.seq === parent)) {
      throw new QuillError(`"${short(name)}" can't go inside itself.`, "Choose a notebook that isn't in it.");
    }
  }
  requireFree(db, name, parent, seq);
  db.run("UPDATE notebooks SET parent_seq = ? WHERE seq = ?", parent, seq);
}

export function contents(db: Db, seq: number): NotebookContents {
  requireNotebook(db, seq);
  return {
    notes: db.get<{ n: number }>("SELECT count(*) AS n FROM notes WHERE trashed_at IS NULL AND notebook_seq = ?", seq)!.n,
    notebooks: db.get<{ n: number }>("SELECT count(*) AS n FROM notebooks WHERE coalesce(parent_seq, 0) = ?", seq)!.n,
  };
}

/** Deletes the notebook alone. Its notes, those in Trash too, and the notebooks inside it move one level up. */
export function removeNotebook(db: Db, seq: number): NotebookRemoved {
  const { parent_seq: parent } = requireNotebook(db, seq);
  const held = contents(db, seq);
  // Its own name is free for a notebook inside it. No other notebook can have a slash.
  db.run("UPDATE notebooks SET name = ? WHERE seq = ?", `/${seq}`, seq);
  const names = (of: number | null) => db.all<Row>("SELECT seq, parent_seq, name FROM notebooks WHERE coalesce(parent_seq, 0) = ?", of ?? 0);
  const taken = new Set(names(parent).map(({ name }) => name));
  const moving = names(seq);
  const renamed: NotebookRemoved["renamed"] = [];
  const used = new Set([...taken, ...moving.map(({ name }) => name)]);
  for (const child of moving) {
    let { name } = child;
    if (taken.has(name)) {
      for (let n = 2; used.has(name); n++) name = `${child.name} ${n}`;
      used.add(name);
      renamed.push({ from: child.name, to: name });
    }
    db.run("UPDATE notebooks SET parent_seq = ?, name = ? WHERE seq = ?", parent, name, child.seq);
  }
  db.run("UPDATE notes SET notebook_seq = ? WHERE notebook_seq = ?", parent, seq);
  db.run("DELETE FROM notebooks WHERE seq = ?", seq);
  return { ...held, to: parent === null ? null : (readPaths(db).get(parent)?.path ?? null), renamed };
}

export function requireNotebook(db: Db, seq: number): Row {
  const row = db.get<Row>("SELECT seq, parent_seq, name FROM notebooks WHERE seq = ?", seq);
  if (!row) throw new QuillError("That notebook isn't there any more.", "Another program may have deleted it. Its notes moved one level up.");
  return row;
}

function requireFree(db: Db, name: string, parent: number | null, self = 0): void {
  if (!db.get("SELECT 1 FROM notebooks WHERE coalesce(parent_seq, 0) = ? AND name = ? AND seq <> ?", parent ?? 0, name, self)) return;
  const where = parent === null ? "There is" : `"${short(requireNotebook(db, parent).name)}"`;
  throw new QuillError(`${where} already ${parent === null ? "" : "has "}a notebook called "${short(name)}".`, "Choose another name, or rename that one first.");
}

const short = (name: string) => truncate(name, 40);

/** The name as it's kept: trimmed, and with one spelling for letters such as é that Unicode can write in two ways. */
function checkName(raw: string): string {
  const name = raw.trim().normalize("NFC");
  if (!name) throw new QuillError("A notebook needs a name.", "Type at least one character.");
  if (/[/\p{Cc}\p{Zl}\p{Zp}]/u.test(name)) {
    throw new QuillError("A notebook's name can't contain a slash or a line break.", "A slash separates a notebook from the one it's in, as in Work/API.");
  }
  const length = characters(name);
  if (length > MAX_NOTEBOOK_LENGTH) throw new QuillError(`The name is ${length} characters long; the limit is ${MAX_NOTEBOOK_LENGTH}.`, "Use a shorter name.");
  return name;
}
