import type { Argv } from "yargs";
import type { Note } from "../note.js";
import { displayWidth, formatDate, MAX_TITLE, type Output, padEnd, truncate } from "../ui/format.js";
import type { Option } from "./command.js";

/** `--json` in help. `what` is "an array of notes" or "the note". */
export const jsonOption = (what: string): Option => ({
  flags: "--json",
  description: `Print ${what} as JSON (keys: id, title, body, tags, createdAt, updatedAt)`,
});

export const withJson = <T>(y: Argv<T>) => y.option("json", { type: "boolean", default: false });

/** A note with its keys in a fixed order, so `--json` output is stable. */
const ordered = (n: Note): Note => ({
  id: n.id,
  title: n.title,
  body: n.body,
  tags: n.tags,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});

/** `--json` output: pretty-printed, no margin and never coloured, ready for jq. */
export function printJson(out: Output, value: Note | readonly Note[]): void {
  const data = Array.isArray(value) ? value.map(ordered) : ordered(value as Note);
  out.raw(`${JSON.stringify(data, null, 2)}\n`);
}

/** One row per note: dim id, the title cut and padded to one column, dim date. */
export function printRows(out: Output, notes: readonly Note[]): void {
  const { line, style } = out;
  const titles = notes.map((note) => truncate(note.title, MAX_TITLE));
  const width = Math.max(...titles.map(displayWidth));
  notes.forEach((note, i) => {
    line(`${style.dim(note.id)}  ${padEnd(titles[i] ?? "", width)}  ${style.dim(formatDate(note.updatedAt))}`);
  });
}
