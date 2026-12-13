import type { NewNote, Note } from "../note.js";

/**
 * Where notes live. Callers only ever see this interface; the JSON adapter
 * (and later SQLite) sit behind it. Later tickets add get/update/remove and
 * bulk export/import (spec #10, *Store*).
 */
export interface Store {
  /** All notes, most recently edited first. */
  list(): Promise<Note[]>;
  create(input: NewNote): Promise<Note>;
}
