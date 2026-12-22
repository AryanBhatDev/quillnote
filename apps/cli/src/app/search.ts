import { type Hit, matchNote } from "../fuzzy.js";
import type { Note, NoteSummary } from "../note.js";

/** The longest a search holds up keys and drawing at a time. One very long note can take longer. */
const STEP_MS = 3;

const ranked = (hits: readonly Hit[]) => hits.toSorted((a, b) => b.score - a.score || b.note.updatedAt.localeCompare(a.note.updatedAt));

/**
 * Finds the notes matching `query`, best first, a few milliseconds at a time:
 * `found` gets the matches in titles and tags, then the ones that count the
 * text too, with `done`. Returns what stops it. Until #37 searches an index,
 * this reads every text, one at a time.
 */
export function search(query: string, notes: readonly NoteSummary[], texts: () => Iterable<Note>, found: (hits: readonly Hit[], done: boolean) => void): () => void {
  const steps = (function* () {
    const inTitles: Hit[] = [];
    for (const note of notes) {
      const hit = matchNote({ ...note, body: "" }, query);
      if (hit) inTitles.push(hit);
      yield;
    }
    found(ranked(inTitles), false);
    const ids = new Set(notes.map((note) => note.id));
    const all: Hit[] = [];
    for (const note of texts()) {
      const hit = ids.has(note.id) ? matchNote(note, query) : undefined;
      if (hit) all.push(hit);
      yield;
    }
    found(ranked(all), true);
  })();
  let timer = setTimeout(function step() {
    const end = performance.now() + STEP_MS;
    while (performance.now() < end) if (steps.next().done) return;
    timer = setTimeout(step, 0);
  }, 0);
  return () => {
    clearTimeout(timer);
    // Ends the read of the database too.
    steps.return();
  };
}
