import { QuillError } from "../errors.js";
import type { NoteChanges } from "../note.js";

/** What became of a save. With a conflict, `id` is a new note that has the text. */
export interface SavedAs {
  id: string;
  revision: number;
  updatedAt: string;
  conflict?: "changed" | "deleted";
}

/**
 * Saves notes on another thread. A save updates the search index, waits for the
 * disk and may wait for another program, which takes longer than a key press may.
 */
export interface Saver {
  /** Resolves once the text is on disk, and fails with a QuillError when it isn't. */
  save(note: { id: string; revision: number }, changes: NoteChanges): Promise<SavedAs>;
  /** Finishes what was asked for and closes the notes. */
  close(): Promise<void>;
}

export type Request = { job: number; dir: string; note: { id: string; revision: number }; changes: NoteChanges } | { close: true };
export type Answer = { job: number; saved: SavedAs } | { job: number; failed: { message: string; hint: string } } | { closed: true };

/** Nothing starts until the first save. */
export function openSaver(dir: string): Saver {
  let worker: Worker | undefined;
  let jobs = 0;
  let closed: (() => void) | undefined;
  const waiting = new Map<number, { resolve(saved: SavedAs): void; reject(error: Error): void }>();

  const start = () => {
    // In the compiled program, packaging/build.ts puts the worker's path here.
    const started = new Worker(process.env.QUILL_SAVE_WORKER ?? new URL("./save-worker.ts", import.meta.url));
    started.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ("closed" in data) return closed?.();
      const job = waiting.get(data.job);
      waiting.delete(data.job);
      if ("saved" in data) job?.resolve(data.saved);
      else job?.reject(new QuillError(data.failed.message, data.failed.hint));
    };
    started.onerror = (event) => {
      event.preventDefault?.();
      // The next save starts another.
      if (worker === started) worker = undefined;
      started.terminate();
      const jobs = [...waiting.values()];
      waiting.clear();
      for (const job of jobs) job.reject(new QuillError(`Saving stopped: ${event.message}`, "quill keeps trying."));
      closed?.();
    };
    return started;
  };

  return {
    save: (note, changes) =>
      new Promise((resolve, reject) => {
        const job = ++jobs;
        waiting.set(job, { resolve, reject });
        (worker ??= start()).postMessage({ job, dir, note, changes } satisfies Request);
      }),
    async close() {
      if (!worker) return;
      const done = new Promise<void>((resolve) => (closed = resolve));
      worker.postMessage({ close: true } satisfies Request);
      await done;
      worker?.terminate();
      worker = undefined;
    },
  };
}
