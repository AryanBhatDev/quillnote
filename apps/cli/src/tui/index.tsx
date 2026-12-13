import type { Readable } from "node:stream";
import type { Context } from "../context.js";
import { editAndSave } from "../editor.js";
import { ExitCode } from "../errors.js";
import type { Note } from "../note.js";
import { MAX_TITLE, truncate } from "../ui/format.js";
import { fullScreen } from "../ui/kit/index.js";
import { failure, type Feedback } from "./actions.js";
import { Browser, type Resume } from "./browser.js";

type Exit = { type: "quit" } | { type: "edit"; note: Note; resume: Pick<Resume, "search"> };

/**
 * `quill` with no arguments on a terminal. Notes are loaded before the screen
 * opens, so a broken notes file or config is a normal two-line error and keys
 * pressed while loading aren't sent to an empty list.
 *
 * `e` closes the browser before the editor opens and opens it again after, so
 * the editor gets the terminal as Ink leaves it: off the alternate screen, out
 * of raw mode, with nothing reading stdin.
 */
export async function browse(ctx: Context): Promise<number> {
  const store = ctx.store();
  let notes = await store.list();
  let resume: Resume | undefined;
  for (;;) {
    const exit = await fullScreen<Exit>(ctx.ui, ({ done }) => (
      <Browser
        notes={notes}
        store={store}
        resume={resume}
        onQuit={() => done({ type: "quit" })}
        onEdit={(note, view) => done({ type: "edit", note, resume: view })}
      />
    ));
    if (exit.type === "quit") return ExitCode.ok;

    let feedback: Feedback;
    try {
      const result = await editAndSave(store, exit.note, { env: ctx.env, ...handOver(ctx.stdin) });
      feedback = result.changed
        ? { state: "success", text: `Saved ${result.note.id}  ${truncate(result.note.title, MAX_TITLE)}` }
        : { state: "info", text: `No changes to ${exit.note.id}; nothing saved.` };
    } catch (error) {
      feedback = failure(error);
    }
    notes = await store.list();
    resume = { ...exit.resume, select: exit.note.id, feedback };
  }
}

/** The libuv handle under a TTY stream; Node doesn't expose read start/stop publicly. */
type TtyHandle = { readStart?(): number; readStop?(): number };

/**
 * Hands the terminal's input to the editor and back. Ink's unmount removes its
 * listener and leaves raw mode, but Node's TTY handle keeps reading, so keys
 * typed into the editor could land in quill's buffer instead (the editor then
 * misses them). Reading stops while the editor runs and starts again after,
 * for the next screen.
 */
function handOver(stdin: Readable): { suspend(): void; resume(): void } {
  const handle = (stdin as Readable & { _handle?: TtyHandle })._handle;
  return {
    suspend: () => void handle?.readStop?.(),
    resume: () => void handle?.readStart?.(),
  };
}
