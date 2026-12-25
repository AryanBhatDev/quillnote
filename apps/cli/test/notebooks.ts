import { openNotes } from "../src/store/notes.js";

/** Puts notes into notebooks (made as needed, `parent/child` nests; list the parent first). */
export function putInNotebooks(dir: string, notebooks: Record<string, readonly string[]>): void {
  const store = openNotes(dir);
  const seqs = new Map<string, number>();
  for (const [path, ids] of Object.entries(notebooks)) {
    const names = path.split("/");
    const seq = store.createNotebook(names.at(-1)!, seqs.get(names.slice(0, -1).join("/")) ?? null);
    seqs.set(path, seq);
    store.moveNotes(ids, seq);
  }
  store.close();
}
