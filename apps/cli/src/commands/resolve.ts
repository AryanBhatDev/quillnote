import { QuillError, UsageError } from "../errors.js";
import type { NoteSummary } from "../note.js";
import type { Notes, OpenNote } from "../store/notes.js";
import { MAX_TITLE, truncate } from "../ui/format.js";

/** The id argument of `show`/`rm`, or a usage error when it's missing. */
export function idArgument(command: string, positionals: readonly (string | number)[]): string {
  const id = positionals[0] === undefined ? "" : String(positionals[0]).trim();
  if (!id) {
    throw new UsageError("Which note? Give its id.", `e.g. quill ${command} k3f9a2. Run quill list to see ids.`);
  }
  return id.toLowerCase();
}

/** An ambiguous prefix lists at most this many matches, so a short prefix can't flood the terminal. */
const SHOWN_MATCHES = 10;

/** The note whose id is `prefix`, or the one note whose id starts with it. */
export function resolveNote(store: Notes, prefix: string, where = { trashed: false }): NoteSummary {
  const { total, notes } = store.withPrefix(prefix, SHOWN_MATCHES, where);
  const [only] = notes;
  if (total === 1 && only) return only;
  if (total === 0 && where.trashed) throw new QuillError(`No note in Trash has the id "${prefix}".`, "Run quill trash to see what's there.");
  if (total === 0) {
    const inTrash = store.withPrefix(prefix, 1, { trashed: true }).notes[0];
    if (inTrash) throw new QuillError(`No note has the id "${prefix}".`, `It's in Trash. Run quill trash restore ${inTrash.id} to bring it back.`);
    throw noSuchNote(prefix);
  }
  throw new QuillError(
    `"${prefix}" matches ${total} notes.`,
    "Type more of the id to pick one:",
    [
      ...notes.map((n) => `${n.id}  ${truncate(n.title, MAX_TITLE)}`),
      ...(total > SHOWN_MATCHES ? [`and ${total - SHOWN_MATCHES} more`] : []),
    ],
  );
}

/** The same, with the note's text. */
export function openNote(store: Notes, prefix: string, where = { trashed: false }): OpenNote {
  const note = store.get(resolveNote(store, prefix, where).id, where);
  // Another program can delete it between the two reads.
  if (!note) throw noSuchNote(prefix);
  return note;
}

const noSuchNote = (id: string) => new QuillError(`No note has the id "${id}".`, "Run quill list to see note ids.");
