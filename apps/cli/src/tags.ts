import { normaliseTags } from "./note.js";

/** A tag with how many notes have it or a tag under it. */
export interface TagCount {
  tag: string;
  notes: number;
}

/** Tags as typed in a field that had `before`. New ones lose a # and empty parts; ones 0.2 wrote differently stay as they are. */
export function typedTags(text: string, before: readonly string[]): string[] {
  const known = new Set(before);
  const tidy = (tag: string) => tag.replace(/^#+/, "").split("/").map((part) => part.trim()).filter(Boolean).join("/");
  return normaliseTags(normaliseTags([text]).map((tag) => (known.has(tag) ? tag : tidy(tag))));
}

/** `work/api/v2` is inside `work` and `work/api`. */
function* withParents(tag: string): Generator<string> {
  for (let end = tag.indexOf("/"); end !== -1; end = tag.indexOf("/", end + 1)) {
    // 0.2 allowed tags such as "/x" and "a//b"; the empty parts aren't tags.
    if (end > 0 && tag[end - 1] !== "/") yield tag.slice(0, end);
  }
  if (tag) yield tag;
}

/** Every tag and every parent of one, each followed by those under it. `notes` is the tags of each note. */
export function countTags(notes: Iterable<readonly string[]>): TagCount[] {
  const counter = tagCounter();
  for (const tags of notes) counter.add(tags);
  return counter.counts();
}

/** The same, a note at a time, for the app, which can't stop for all of them at once. */
export function tagCounter(): { add(tags: readonly string[]): void; counts(): TagCount[] } {
  const counts = new Map<string, { tag: string; notes: number; last: number }>();
  // What each written tag adds to, worked out once: thousands of notes share a tag.
  const adds = new Map<string, { notes: number; last: number }[]>();
  let note = 0;
  const add = (tags: readonly string[]) => {
    note++;
    for (const path of tags) {
      let entries = adds.get(path);
      if (!entries) {
        entries = [...withParents(path)].map((tag) => {
          let entry = counts.get(tag);
          if (!entry) counts.set(tag, (entry = { tag, notes: 0, last: 0 }));
          return entry;
        });
        adds.set(path, entries);
      }
      for (const entry of entries) {
        // A note with work and work/api is one note under work.
        if (entry.last === note) continue;
        entry.last = note;
        entry.notes++;
      }
    }
  };
  // "/" sorts before everything else here, so work/api comes before work-life.
  const sorted = () => [...counts.values()]
    .map(({ tag, notes: count }) => ({ tag, count, key: tag.replaceAll("/", "\0") }))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map(({ tag, count }) => ({ tag, notes: count }));
  return { add, counts: sorted };
}
