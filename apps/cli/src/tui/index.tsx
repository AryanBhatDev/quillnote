import type { Context } from "../context.js";
import { ExitCode } from "../errors.js";
import { fullScreen } from "../ui/kit/index.js";
import { Browser } from "./browser.js";

/**
 * `quill` with no arguments on a terminal. Notes are loaded before the screen
 * opens, so a broken notes file or config is a normal two-line error and keys
 * pressed while loading aren't sent to an empty list.
 */
export async function browse(ctx: Context): Promise<number> {
  const store = ctx.store();
  const notes = await store.list();
  await fullScreen<void>(ctx.ui, ({ done }) => <Browser notes={notes} store={store} env={ctx.env} onQuit={() => done()} />);
  return ExitCode.ok;
}
