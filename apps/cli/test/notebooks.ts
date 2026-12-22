import { Database } from "bun:sqlite";
import { join } from "node:path";

/** Puts notes into notebooks (made as needed, `parent/child` nests). Nothing in quill can do that until #52. */
export function putInNotebooks(dir: string, notebooks: Record<string, readonly string[]>): void {
  const db = new Database(join(dir, "notes.db"));
  const seqs = new Map<string, number>();
  for (const [path, ids] of Object.entries(notebooks)) {
    const names = path.split("/");
    const parent = seqs.get(names.slice(0, -1).join("/")) ?? null;
    const { seq } = db.query("INSERT INTO notebooks (parent_seq, name, created_at) VALUES (?, ?, ?) RETURNING seq").get(parent, names.at(-1)!, "2026-01-01T00:00:00.000Z") as { seq: number };
    seqs.set(path, seq);
    for (const id of ids) db.run("UPDATE notes SET notebook_seq = ? WHERE id = ?", [seq, id]);
  }
  db.close();
}
