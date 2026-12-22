import { randomInt } from "node:crypto";
import { QuillError } from "./errors.js";
import { truncate } from "./ui/format.js";

export interface Note {
  id: string;
  title: string;
  /** Markdown. */
  body: string;
  tags: string[];
  /** ISO-8601. */
  createdAt: string;
  /** ISO-8601. */
  updatedAt: string;
}

/** A note as lists show it, without its text. */
export type NoteSummary = Omit<Note, "body">;

export interface NewNote {
  title: string;
  body?: string;
  tags?: string[];
  /** The key of the notebook it goes in. */
  notebook?: number | null;
}

/** Where a note is kept and how it's marked. Changing these isn't an edit: the note keeps its revision and the time of its last edit. */
export interface Placement {
  /** Null outside every notebook. */
  notebook: { seq: number; path: string } | null;
  favorite: boolean;
  pinned: boolean;
  /** ISO-8601; null when it isn't archived. */
  archivedAt: string | null;
  /** ISO-8601; only on a note in Trash. */
  trashedAt?: string;
}

/** A note as `Notes.list` gives it. */
export type ListedNote = NoteSummary & Placement;

/** A note's editable fields, as saved by `Store.update`. */
export interface NoteChanges {
  title: string;
  body: string;
  tags: string[];
}

export const MAX_TITLE_LENGTH = 200;
export const MAX_TAG_LENGTH = 32;

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** Characters as a person counts them: an emoji or an accented letter is one. */
export const characters = (text: string) => [...segmenter.segment(text)].length;

/**
 * Tags as typed (each may hold several, comma-separated) → trimmed, lowercased,
 * deduplicated, without empties, in first-seen order.
 */
export function normaliseTags(raw: readonly string[]): string[] {
  const tags = raw.flatMap((entry) => entry.split(",")).map((tag) => tag.trim().toLowerCase());
  return [...new Set(tags.filter(Boolean))];
}

/** Throws a QuillError when the title or a tag is over its length limit. */
function checkLimits(input: NewNote): void {
  const titleLength = characters(input.title);
  if (titleLength > MAX_TITLE_LENGTH) {
    throw new QuillError(
      `The title is ${titleLength} characters long; the limit is ${MAX_TITLE_LENGTH}.`,
      "Shorten the first line. Longer text can go in the body.",
    );
  }
  for (const tag of input.tags ?? []) {
    const tagLength = characters(tag);
    if (tagLength > MAX_TAG_LENGTH) {
      throw new QuillError(
        `The tag "${truncate(tag, 20)}" is ${tagLength} characters long; the limit is ${MAX_TAG_LENGTH}.`,
        "Use a shorter tag.",
      );
    }
  }
}

const ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
export const ID_LENGTH = 6;

/** A 6-character lowercase base36 id that isn't in `taken`. */
export function newId(taken: Pick<ReadonlySet<string>, "has">): string {
  for (;;) {
    let id = "";
    for (let i = 0; i < ID_LENGTH; i++) id += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
    if (!taken.has(id)) return id;
  }
}

/**
 * Turns free text into a note: a single line becomes the title with an empty
 * body; with more lines, the first is the title and the rest is the body.
 */
export function noteFromText(text: string): NewNote {
  const [first = "", ...rest] = text.trim().split(/\r?\n/);
  return { title: first.trim(), body: rest.join("\n").trim(), tags: [] };
}

/** A new note from `input`, with tags normalised and length limits enforced. */
export function createNote(input: NewNote, taken: Pick<ReadonlySet<string>, "has">, now: Date): Note {
  const tags = normaliseTags(input.tags ?? []);
  checkLimits({ title: input.title, tags });
  const timestamp = now.toISOString();
  return {
    id: newId(taken),
    title: input.title,
    body: input.body ?? "",
    tags,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

/** `note` with `changes` applied (tags normalised, limits enforced) and `updatedAt` set to `now`. */
export function updateNote(note: Note, changes: NoteChanges, now: Date): Note {
  const tags = normaliseTags(changes.tags);
  checkLimits({ title: changes.title, tags });
  return { ...note, title: changes.title, body: changes.body, tags, updatedAt: now.toISOString() };
}
