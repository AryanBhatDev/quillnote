import type { NewNote, Note, NoteChanges } from "../note.js";

/**
 * Where notes live. Callers only ever see this interface; the JSON adapter
 * (and later SQLite) sit behind it.
 */
export interface Store {
  /** All notes, most recently edited first. */
  list(): Promise<Note[]>;
  create(input: NewNote): Promise<Note>;
  /**
   * Replaces the title, body and tags of the note with exactly this id and sets
   * its `updatedAt` to now. Resolves to the saved note, or undefined when there was none.
   * Adapters build the note with `updateNote()` so tags and limits follow the same rules.
   */
  update(id: string, changes: NoteChanges): Promise<Note | undefined>;
  /** Deletes the note with exactly this id. Resolves to false when there was none. */
  remove(id: string): Promise<boolean>;
  /** Adds whole notes as they are (ids and timestamps kept). For migration and fixtures. */
  import(notes: readonly Note[]): Promise<void>;
}
