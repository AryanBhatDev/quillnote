import { QuillError } from "../errors.js";
import { openNotes } from "../store/notes.js";

/** Fails when `dir` has notes that can't be opened, such as those from 0.2. Changes nothing. */
export function checkNotes(dir: string): void {
  const notes = openNotes(dir);
  try {
    notes.check();
  } finally {
    notes.close();
  }
}

/** 0.2 could keep notes as JSON. Now JSON is only something to print. */
export const noJson = () =>
  new QuillError("Notes are always kept in SQLite now, not JSON.", "To get a copy as JSON, run quill list --json > my-notes.json.");
