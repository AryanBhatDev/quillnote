import { randomInt } from "node:crypto";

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

export interface NewNote {
  title: string;
  body?: string;
  tags?: string[];
}

const ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
export const ID_LENGTH = 6;

/** A 6-character lowercase base36 id that isn't in `taken`. */
export function newId(taken: ReadonlySet<string>): string {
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

export function createNote(input: NewNote, taken: ReadonlySet<string>, now: Date): Note {
  const timestamp = now.toISOString();
  return {
    id: newId(taken),
    title: input.title,
    body: input.body ?? "",
    tags: input.tags ?? [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
