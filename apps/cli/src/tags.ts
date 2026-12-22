/** A tag with how many notes have it or a tag under it. */
export interface TagCount {
  tag: string;
  notes: number;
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
  const counts = new Map<string, number>();
  for (const tags of notes) {
    // A note with work and work/api is one note under work.
    for (const tag of new Set(tags.flatMap((path) => [...withParents(path)]))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  // "/" sorts before everything else here, so work/api comes before work-life.
  return [...counts]
    .map(([tag, count]) => ({ tag, notes: count, key: tag.replaceAll("/", "\0") }))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map(({ tag, notes: count }) => ({ tag, notes: count }));
}
