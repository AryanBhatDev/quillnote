import type { ListedNote } from "../note.js";
import type { Filter, Notebook } from "../store/notes.js";
import type { TagCount } from "../tags.js";
import { scrollTop } from "./layout.js";

/** Something in the left pane that notes can be in. */
export type Place = { kind: "all" | "recent" | "favorites" | "archive" } | { kind: "trash" } | { kind: "notebook"; seq: number } | { kind: "tag"; tag: string };

/** A row of the left pane. */
export interface PlaceRow {
  place: Place;
  /** The same for the same place after the notes were read again. */
  key: string;
  name: string;
  depth: number;
  /** How many notes are in it and in what's inside it. */
  count: number;
  /** Whether what's inside it is hidden. Undefined when nothing is. */
  folded: boolean | undefined;
}

/** How many notes Recent has. */
const RECENT = 20;

export const keyOf = (place: Place) => (place.kind === "notebook" ? `notebook ${place.seq}` : place.kind === "tag" ? `tag ${place.tag}` : place.kind);

/**
 * The left pane from top to bottom: the fixed places, the notebooks, the tags.
 * Notebooks start open and tags closed, because there can be thousands;
 * `flipped` has the keys of those the user has changed.
 */
export function placeRows(all: readonly ListedNote[], trashed: number, notebooks: readonly Notebook[], tags: readonly TagCount[], flipped: ReadonlySet<string>): PlaceRow[] {
  let archived = 0;
  let favorites = 0;
  for (const note of all) {
    if (note.archivedAt !== null) archived++;
    else if (note.favorite) favorites++;
  }
  const kept = all.length - archived;
  const fixed = (kind: "all" | "recent" | "favorites" | "archive" | "trash", name: string, count: number): PlaceRow => ({ place: { kind }, key: kind, name, depth: 0, count, folded: undefined });
  return [
    fixed("all", "All notes", kept),
    fixed("recent", "Recent", Math.min(RECENT, kept)),
    fixed("favorites", "Favorites", favorites),
    fixed("archive", "Archive", archived),
    fixed("trash", "Trash", trashed),
    ...open(notebooks.map(({ seq, name, depth, notes }) => ({ place: { kind: "notebook", seq }, name, depth, count: notes })), false, flipped),
    ...open(tagTree(tags), true, flipped),
  ];
}

/** A line of the left pane: one of its rows, a heading over some, or what to do when there's nothing under it. */
export type PlaceLine = { row: number } | { heading: string } | { hint: string };

export function placeLines(rows: readonly PlaceRow[]): PlaceLine[] {
  const lines = rows.map((_, row): PlaceLine => ({ row }));
  const first = (kind: Place["kind"]) => rows.findIndex(({ place }) => place.kind === kind);
  const [notebook, tag] = [first("notebook"), first("tag")];
  if (tag >= 0) lines.splice(tag, 0, { heading: "Tags" });
  if (notebook >= 0) lines.splice(notebook, 0, { heading: "Notebooks" });
  else lines.splice(tag >= 0 ? tag : lines.length, 0, { heading: "Notebooks" }, { hint: "N makes one." });
  return lines;
}

/** The first line to show, so the chosen row is among the `height` on screen, with the heading over it when there's room. */
export function placesTop(top: number, lines: readonly PlaceLine[], selected: number, height: number): number {
  const line = lines.findIndex((one) => "row" in one && one.row === selected);
  const next = scrollTop(top, Math.max(0, line), height, lines.length);
  return next === line && next > 0 && height > 1 && "heading" in lines[next - 1]! ? next - 1 : next;
}

type Entry = Pick<PlaceRow, "place" | "name" | "depth" | "count">;

/** The tags as a tree. Each comes after the ones it's inside. */
function tagTree(tags: readonly TagCount[]): Entry[] {
  const parents: string[] = [];
  return tags.map(({ tag, notes }) => {
    while (parents.length > 0 && !tag.startsWith(`${parents.at(-1)}/`)) parents.pop();
    const depth = parents.length;
    // 0.2 allowed tags such as "work/", which has no name of its own.
    const name = (depth > 0 && tag.slice(parents.at(-1)!.length + 1)) || tag;
    parents.push(tag);
    return { place: { kind: "tag", tag }, name: `#${name}`, depth, count: notes };
  });
}

/** A tree without what's inside the closed ones. */
function open(tree: readonly Entry[], closedAtFirst: boolean, flipped: ReadonlySet<string>): PlaceRow[] {
  const rows: PlaceRow[] = [];
  for (let i = 0; i < tree.length; i++) {
    const entry = tree[i]!;
    const key = keyOf(entry.place);
    const folded = (tree[i + 1]?.depth ?? 0) > entry.depth ? flipped.has(key) !== closedAtFirst : undefined;
    rows.push({ ...entry, key, folded });
    if (folded) while ((tree[i + 1]?.depth ?? 0) > entry.depth) i++;
  }
  return rows;
}

/** The notes in `place`, which `all` has unless it's Trash, pinned ones first. Recent stays in order of time, and only Archive has archived notes. */
export function notesIn(place: Exclude<Place, { kind: "trash" }>, all: readonly ListedNote[], notebooks: readonly Notebook[]): readonly ListedNote[] {
  if (place.kind === "archive") return pinnedFirst(all.filter((note) => note.archivedAt !== null));
  const kept = all.filter((note) => note.archivedAt === null);
  switch (place.kind) {
    case "all":
      return pinnedFirst(kept);
    case "recent":
      return kept.slice(0, RECENT);
    case "favorites":
      return pinnedFirst(kept.filter((note) => note.favorite));
    case "tag": {
      const inside = `${place.tag}/`;
      return pinnedFirst(kept.filter((note) => note.tags.some((tag) => tag === place.tag || tag.startsWith(inside))));
    }
    case "notebook": {
      const seqs = insideOf(place.seq, notebooks);
      return pinnedFirst(kept.filter((note) => note.notebook !== null && seqs.has(note.notebook.seq)));
    }
  }
}

/** The same notes for a search, except that one from All notes finds archived ones too. */
export function filterOf(place: Place): Filter | undefined {
  switch (place.kind) {
    case "all":
      return undefined;
    case "recent":
      return { archived: false, limit: RECENT };
    case "favorites":
      return { archived: false, favorite: true };
    case "archive":
      return { archived: true };
    case "trash":
      return { trashed: true };
    case "tag":
      return { archived: false, tag: place.tag };
    case "notebook":
      return { archived: false, notebook: place.seq };
  }
}

/** The notebook and those inside it, which follow it, each at a greater depth. */
export function insideOf(seq: number, notebooks: readonly Notebook[]): Set<number> {
  const start = notebooks.findIndex((notebook) => notebook.seq === seq);
  const inside = new Set([seq]);
  for (let i = start + 1; start >= 0 && notebooks[i] && notebooks[i]!.depth > notebooks[start]!.depth; i++) inside.add(notebooks[i]!.seq);
  return inside;
}

const pinnedFirst = (notes: readonly ListedNote[]): readonly ListedNote[] =>
  notes.some((note) => note.pinned) ? [...notes.filter((note) => note.pinned), ...notes.filter((note) => !note.pinned)] : notes;
