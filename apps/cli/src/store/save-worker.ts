import { QuillError } from "../errors.js";
import { type Notes, openNotes } from "./notes.js";
import { saveOrCopy } from "./save.js";
import type { Answer, Request } from "./saver.js";

/** The other side of saver.ts, on its own thread with its own connection. */
declare const self: { onmessage: (event: { data: Request }) => void; postMessage(answer: Answer): void };

let store: Notes | undefined;

/** How long one step of cleaning Trash may hold up a save. */
const CLEAN_MS = 8;

self.onmessage = ({ data }) => {
  if ("close" in data) {
    store?.close();
    store = undefined;
    return self.postMessage({ closed: true });
  }
  if ("clean" in data) {
    let cleaned = { deleted: 0, more: false };
    try {
      store ??= openNotes(data.dir);
      cleaned = store.cleanTrash(CLEAN_MS);
    } catch {
      store?.close();
      store = undefined;
    }
    return self.postMessage({ cleaned });
  }
  const { job, dir, note, changes } = data;
  try {
    store ??= openNotes(dir);
    const { note: saved, conflict } = saveOrCopy(store, note, changes);
    self.postMessage({ job, saved: { id: saved.id, revision: saved.revision, updatedAt: saved.updatedAt, ...(conflict ? { conflict } : {}) } });
  } catch (error) {
    // After a failure the connection may be a read-only one, so the next save opens a new one.
    store?.close();
    store = undefined;
    const known = error instanceof QuillError;
    self.postMessage({
      job,
      failed: known ? { message: error.message, hint: error.hint } : { message: `Saving failed: ${error instanceof Error ? error.message : String(error)}`, hint: "quill keeps trying." },
    });
  }
};
