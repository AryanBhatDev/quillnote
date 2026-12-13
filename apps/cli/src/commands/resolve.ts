import { QuillError, UsageError } from "../errors.js";
import type { Note } from "../note.js";
import type { Store } from "../store/store.js";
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
export async function resolveNote(store: Store, prefix: string): Promise<Note> {
  const notes = await store.list();
  const exact = notes.find((n) => n.id === prefix);
  if (exact) return exact;
  const matches = notes.filter((n) => n.id.startsWith(prefix));
  const [only] = matches;
  if (matches.length === 1 && only) return only;
  if (matches.length === 0) {
    throw new QuillError(`No note has the id "${prefix}".`, "Run quill list to see note ids.");
  }
  throw new QuillError(
    `"${prefix}" matches ${matches.length} notes.`,
    "Type more of the id to pick one:",
    [
      ...matches.slice(0, SHOWN_MATCHES).map((n) => `${n.id}  ${truncate(n.title, MAX_TITLE)}`),
      ...(matches.length > SHOWN_MATCHES ? [`and ${matches.length - SHOWN_MATCHES} more`] : []),
    ],
  );
}
