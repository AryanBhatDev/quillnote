/** Search over one version's docs. Runs in the browser on an index built with the site. */

export interface SearchEntry {
  href: string;
  /** The page's title. */
  page: string;
  /** The section's heading; missing for a page's introduction. */
  heading?: string;
  text: string;
}

export interface SearchResult extends SearchEntry {
  /** The part of the text around the first match. */
  snippet: string;
}

const LIMIT = 10;
const SNIPPET = 110;

export const searchTerms = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

/** How well one term matches: a title counts most, then a heading, then the text. Starting a word beats being inside one. */
function score(entry: SearchEntry, term: string): number {
  const place = (text: string, weight: number) => {
    const lower = text.toLowerCase();
    const at = lower.indexOf(term);
    if (at < 0) return 0;
    const starts = new RegExp(`(^|[^\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").test(lower);
    return starts ? weight : weight / 4;
  };
  return (entry.heading ? place(entry.heading, 10) + place(entry.page, 3) : place(entry.page, 12)) + place(entry.text, 2);
}

/**
 * The best sections for a query. Sections with every word come first; if there
 * are none, a question typed in full still finds the sections with most of its words.
 */
export function search(index: readonly SearchEntry[], query: string): SearchResult[] {
  const terms = searchTerms(query);
  if (terms.length === 0) return [];
  const ranked = index.map((entry) => {
    const scores = terms.map((term) => score(entry, term));
    return { entry, matched: scores.filter((s) => s > 0).length, total: scores.reduce((a, b) => a + b, 0) };
  });
  const complete = ranked.filter((r) => r.matched === terms.length);
  // Loose matches ignore short words such as "do" and "a".
  const long = terms.filter((term) => term.length > 3);
  const found = complete.length
    ? complete
    : ranked
        .map((r) => ({ ...r, total: long.reduce((sum, term) => sum + score(r.entry, term), 0) }))
        .filter((r) => r.total > 0);
  return found
    .sort((a, b) => b.total - a.total)
    .slice(0, LIMIT)
    .map(({ entry }) => ({ ...entry, snippet: snippet(entry.text, terms) }));
}

function snippet(text: string, terms: readonly string[]): string {
  if (text.length <= SNIPPET) return text;
  const lower = text.toLowerCase();
  const found = terms.map((term) => lower.indexOf(term)).filter((at) => at >= 0);
  const first = found.length ? Math.min(...found) : 0;
  const start = first <= SNIPPET / 2 ? 0 : text.indexOf(" ", first - 40) + 1;
  const end = text.lastIndexOf(" ", start + SNIPPET);
  const cut = text.slice(start, end > first ? end : start + SNIPPET);
  return `${start > 0 ? "… " : ""}${cut}${start + cut.length < text.length ? " …" : ""}`;
}
