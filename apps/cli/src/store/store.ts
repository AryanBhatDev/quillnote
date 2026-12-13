import type { NewNote, Note } from "../note.js";

/**
 * Where notes live. Callers only ever see this interface; the JSON adapter
 * (and later SQLite) sit behind it. `update` arrives with `quill edit`.
 */
export interface Store {
  /** All notes, most recently edited first. */
  list(): Promise<Note[]>;
  create(input: NewNote): Promise<Note>;
  /** Deletes the note with exactly this id. Resolves to false when there was none. */
  remove(id: string): Promise<boolean>;
  /** Adds whole notes as they are (ids and timestamps kept). For migration and fixtures. */
  import(notes: readonly Note[]): Promise<void>;
}
