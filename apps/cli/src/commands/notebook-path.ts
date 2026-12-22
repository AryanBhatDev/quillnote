import { QuillError, UsageError } from "../errors.js";
import type { Notebook, Notes } from "../store/notes.js";
import { closest } from "../suggest.js";
import { truncate } from "../ui/format.js";

/** What people type for "outside every notebook". */
export const TOP = "/";

/** The notebook at `path`. One that differs only in case is found too, when there is only one. */
export function notebookAt(store: Notes, path: string): Notebook {
  const typed = path.normalize("NFC").split("/").map((name) => name.trim()).join("/");
  if (!typed) throw new UsageError("Which notebook?", "Give its name, e.g. Work or Work/API. Run quill notebook to see them all.");
  const all = store.notebooks();
  const exact = all.find((notebook) => notebook.path === typed);
  if (exact) return exact;
  const close = all.filter((notebook) => notebook.path.toLowerCase() === typed.toLowerCase());
  if (close.length === 1) return close[0]!;
  const shown = truncate(typed, 60);
  if (close.length > 1) throw new QuillError(`"${shown}" could be ${close.length} notebooks.`, "Type it exactly as it's written:", close.map((notebook) => notebook.path));
  const guess = closest(typed, all.map((notebook) => notebook.path));
  throw new QuillError(`There is no notebook "${shown}".`, `${guess ? `Did you mean "${guess}"? ` : ""}Create it with quill notebook new "${shown}".`);
}

/** The key of the notebook at `path`, or null for `/`. */
export const placeAt = (store: Notes, path: string) => (path.trim() === TOP ? null : notebookAt(store, path).seq);
