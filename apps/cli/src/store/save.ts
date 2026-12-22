import type { Note, NoteChanges } from "../note.js";
import type { Notes, OpenNote } from "./notes.js";

export interface Kept {
  note: OpenNote;
  /** What another program did to the note meanwhile. If anything, `note` is a new one with this text. */
  conflict?: "changed" | "deleted";
}

/** Saves `changes` to `note` if it's still as it was read. If it isn't, they go into a new note, so neither text is lost. */
export function saveOrCopy(store: Notes, note: Pick<Note, "id"> & { revision: number }, changes: NoteChanges): Kept {
  const saved = store.update(note.id, note.revision, changes);
  if (!saved) return { note: store.create(changes), conflict: "deleted" };
  return { note: saved.note, ...(saved.conflict ? { conflict: "changed" } : {}) };
}
