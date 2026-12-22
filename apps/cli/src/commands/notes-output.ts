import type { Argv } from "yargs";
import type { Note, NoteSummary, Placement } from "../note.js";
import { displayWidth, formatDate, MAX_TITLE, type Output, padEnd, truncate } from "../ui/format.js";
import type { Option } from "./command.js";

/** `--json` in help. `what` is "an array of notes" or "the note". */
export const jsonOption = (what: string): Option => ({
  flags: "--json",
  description: `Print ${what} as JSON (keys: id, title, body, tags, createdAt, updatedAt, notebook, favorite, pinned, archivedAt)`,
});

export const withJson = <T>(y: Argv<T>) => y.option("json", { type: "boolean", default: false });

/** A note with its keys in a fixed order, so `--json` output is stable. */
const ordered = (n: Note & Placement) => ({
  id: n.id,
  title: n.title,
  body: n.body,
  tags: n.tags,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
  // 0.2 had only the keys above. New ones go below.
  notebook: n.notebook?.path ?? null,
  favorite: n.favorite,
  pinned: n.pinned,
  archivedAt: n.archivedAt,
  ...(n.trashedAt === undefined ? {} : { trashedAt: n.trashedAt }),
});

/** `--json` output: pretty-printed, no margin and never coloured, ready for jq. */
export function printJson(out: Output, note: Note & Placement): void {
  out.raw(`${JSON.stringify(ordered(note), null, 2)}\n`);
}

/** The same for an array, written one note at a time so the notes are never all in memory. */
export async function printJsonArray(out: Output, notes: Iterable<Note & Placement>): Promise<void> {
  let count = 0;
  for (const note of notes) {
    // Line breaks inside a note are escaped in JSON, so every real one is layout.
    const text = JSON.stringify(ordered(note), null, 2).replaceAll("\n", "\n  ");
    await out.raw(`${count++ === 0 ? "[" : ","}\n  ${text}`);
  }
  await out.raw(count === 0 ? "[]\n" : "\n]\n");
}

/** One row per note: dim id, the title cut and padded to one column, dim date. */
export function printRows(out: Output, notes: readonly NoteSummary[]): void {
  const { line, style } = out;
  const titles = notes.map((note) => truncate(note.title, MAX_TITLE));
  const width = Math.max(...titles.map(displayWidth));
  notes.forEach((note, i) => {
    line(`${style.dim(note.id)}  ${padEnd(titles[i] ?? "", width)}  ${style.dim(formatDate(note.updatedAt))}`);
  });
}
