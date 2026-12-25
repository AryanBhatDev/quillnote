import type { Hit } from "./search.js";

/** What a search found. */
export interface Results {
  /** Best first, at most MOST. */
  hits: Hit[];
  /** Whether there are more than that. */
  more: boolean;
  /** Why it couldn't be done. */
  error?: { message: string; hint: string };
  /** Something the user should know, once (see Notes.notice). */
  notice?: string;
}

/** Reading and marking the text of each match is the largest part of a search for a common word: 200 took up to 16 ms, 50 about 5. */
export const MOST = 50;

/**
 * Searches on another thread with a connection of its own, because a common word
 * takes 4 to 10 ms, and making a damaged index again takes seconds.
 */
export interface Searcher {
  /** Gets ready, so the first search is as fast as the rest. */
  warm(): void;
  /**
   * Calls `found` once, and never at once, unless there's a newer search or the returned
   * function is called first. `notebook` is the seq of the only one to look in.
   */
  search(query: string, notebook: number | undefined, found: (results: Results) => void): () => void;
  /** Closes the notes. Nothing is searched after this. */
  close(): Promise<void>;
}

export type Request = { dir: string; query?: string; notebook?: number | undefined } | { close: true };
export type Answer = Results | { closed: true };

interface Job {
  query: string;
  notebook: number | undefined;
  found(results: Results): void;
}

/** How long closing waits for the thread. Everything it writes is in a transaction, so stopping it loses nothing. */
const CLOSE_MS = 2000;

/** Nothing starts until `warm` or the first search. */
export function openSearcher(dir: string): Searcher {
  let worker: Worker | undefined;
  /** The one the worker has. Only one at a time, so what's typed meanwhile never queues up. */
  let running: Job | undefined;
  /** The newest one, if its answer is still wanted. */
  let wanted: Job | undefined;
  let notice: string | undefined;
  let closed: (() => void) | undefined;
  /** Closing has begun, so nothing may start any more. */
  let over = false;

  const send = (job: Job) => {
    running = job;
    (worker ??= start()).postMessage({ dir, query: job.query, notebook: job.notebook } satisfies Request);
  };
  const deliver = (job: Job, results: Results) => {
    wanted = undefined;
    const said = notice;
    notice = undefined;
    job.found({ ...results, ...(said === undefined ? {} : { notice: said }) });
  };
  const start = () => {
    // In the compiled program, packaging/build.ts puts the worker's path here.
    const started = new Worker(process.env.QUILL_SEARCH_WORKER ?? new URL("./search-worker.ts", import.meta.url));
    started.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ("closed" in data) return closed?.();
      notice = data.notice ?? notice;
      const done = running;
      running = undefined;
      if (!wanted) return;
      if (done === wanted) deliver(done, data);
      else send(wanted);
    };
    const stopped = (why: string) => {
      if (worker !== started) return;
      // The next search starts another.
      worker = undefined;
      started.terminate();
      running = undefined;
      if (wanted) deliver(wanted, { hits: [], more: false, error: { message: `Search stopped: ${why}`, hint: "Your notes are fine. Search again to retry." } });
      closed?.();
    };
    started.onerror = (event) => {
      event.preventDefault?.();
      stopped(event.message);
    };
    started.addEventListener("close", () => stopped("its thread ended."));
    return started;
  };

  return {
    warm: () => {
      if (!worker && !over) (worker = start()).postMessage({ dir } satisfies Request);
    },
    search(query, notebook, found) {
      if (over) return () => {};
      const job = { query, notebook, found };
      wanted = job;
      if (!running) send(job);
      return () => {
        if (wanted === job) wanted = undefined;
      };
    },
    async close() {
      over = true;
      wanted = undefined;
      if (!worker) return;
      const done = new Promise<void>((resolve) => (closed = resolve));
      worker.postMessage({ close: true } satisfies Request);
      const timer = setTimeout(() => closed?.(), CLOSE_MS);
      await done;
      clearTimeout(timer);
      worker?.terminate();
      worker = undefined;
    },
  };
}
