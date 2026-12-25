import type { Notebook } from "../store/notes.js";
import type { Message } from "./app.js";

/** A notebook to choose, or null for outside every notebook. */
export interface Option {
  seq: number | null;
  label: string;
}

/**
 * A question at the bottom of the screen, which has the keys until it's
 * answered. `submit` does the work and says how it went. When it fails, the
 * question stays, with the answer as typed and the reason in `problem`.
 */
export type Prompt = {
  title: string;
  problem?: string | undefined;
  /** The key of the notebook it's about. Without that notebook there's nothing left to ask. */
  about?: number | undefined;
} & (
  | { kind: "name"; text: string; submit(name: string): Message }
  | { kind: "choose"; text: string; options: readonly Option[]; selected: number; submit(option: Option): Message }
  | { kind: "confirm"; detail: string; submit(): Message }
);

export const OUTSIDE = "Outside every notebook";

export const optionsFrom = (notebooks: readonly Notebook[]): Option[] => notebooks.map(({ seq, path }) => ({ seq, label: path }));

const plain = (text: string) => text.normalize("NFC").toLowerCase();

/** The options with every typed word in them. Ones whose own name starts with the text come first, then ones whose own name has it. */
export function matchingOptions(options: readonly Option[], typed: string): readonly Option[] {
  const text = plain(typed.trim());
  if (!text) return options;
  const words = text.split(/\s+/);
  const rank = (label: string) => {
    const name = label.slice(label.lastIndexOf("/") + 1);
    return label === text || name.startsWith(text) ? 0 : name.includes(text) ? 1 : 2;
  };
  return options
    .map((option) => ({ option, label: plain(option.label) }))
    .filter(({ label }) => words.every((word) => label.includes(word)))
    .map(({ option, label }) => ({ option, rank: rank(label) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ option }) => option);
}
