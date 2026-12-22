import { QuillError } from "../errors.js";
import { type Notes, openNotes } from "./notes.js";
import { type Answer, MOST, type Request } from "./searcher.js";

/** The other side of searcher.ts, on its own thread with its own connection. */
declare const self: { onmessage: (event: { data: Request }) => void; postMessage(answer: Answer): void };

/** Finds nothing, which takes every step there is, so everything they need is read. */
const NOTHING = "zqxjzqxj";

let store: Notes | undefined;

self.onmessage = ({ data }) => {
  if ("close" in data) {
    store?.close();
    store = undefined;
    return self.postMessage({ closed: true });
  }
  const { dir, query, notebook } = data;
  try {
    store ??= openNotes(dir);
    const hits = store.search(query ?? NOTHING, MOST + 1, notebook);
    // What warming up has to say waits for a search: someone who never searches needn't know.
    if (query === undefined) return;
    const notice = store.notice();
    self.postMessage({ hits: hits.slice(0, MOST), more: hits.length > MOST, ...(notice === undefined ? {} : { notice }) });
  } catch (error) {
    // The next search opens the notes again.
    const notice = store?.notice();
    store?.close();
    store = undefined;
    if (query === undefined) return;
    const known = error instanceof QuillError;
    self.postMessage({
      hits: [],
      more: false,
      error: known ? { message: error.message, hint: error.hint } : { message: `Search failed: ${error instanceof Error ? error.message : String(error)}`, hint: "Your notes are fine. Search again to retry." },
      ...(notice === undefined ? {} : { notice }),
    });
  }
};
