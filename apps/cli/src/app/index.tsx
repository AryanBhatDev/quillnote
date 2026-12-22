/** @jsxImportSource @opentui/react */
import { sep } from "node:path";
import { createRoot } from "@opentui/react";
import { copyText } from "../clipboard.js";
import { resolveConfig } from "../config.js";
import type { Context } from "../context.js";
import { editAndSave } from "../editor.js";
import { ExitCode } from "../errors.js";
import type { Ui } from "../ui/kit/index.js";
import { openSearcher } from "../store/searcher.js";
import { App } from "./app.js";
import { type OpenScreen, openScreen } from "./screen.js";
import { theme } from "./theme.js";
import { AppView, Crash } from "./view.js";

/**
 * `quill` with no arguments on a terminal: notebooks, notes and the selected
 * note side by side. The notes are opened first, so a problem with them is a
 * normal two-line error. However this ends, the terminal is given back first.
 */
export async function openApp(ctx: Context, open: OpenScreen = openScreen): Promise<number> {
  const store = await ctx.store();
  store.check();
  const location = await folder(ctx);
  const searcher = openSearcher((await resolveConfig(ctx.env, ctx.cwd)).dir);
  const screen = await open();
  const { renderer } = screen;
  const { promise: left, resolve: leave, reject: fail } = Promise.withResolvers<number>();
  left.catch(() => {});

  /** Lends the terminal to a prompt or an editor. */
  const lend = async <T,>(use: () => Promise<T>): Promise<T> => {
    await renderer.suspend();
    try {
      return await use();
    } finally {
      await renderer.resume();
    }
  };
  // On a screen of their own, so nothing asked here is left in the shell's history.
  const ui: Ui = { ...ctx.ui, render: (tree) => ctx.ui.render(tree, { fullScreen: true }) };
  let app: App | undefined;
  let root: ReturnType<typeof createRoot> | undefined;
  try {
    app = new App(
      store,
      {
        askForNote: (draft) => lend(async () => (await import("../prompts/index.js")).askForNote(ui, draft)),
        confirmDelete: (note) => lend(async () => (await import("../prompts/index.js")).confirmDelete(ui, note.title)),
        // The stream would go on reading, and take the editor's keys.
        edit: (note) => lend(() => editAndSave(store, note, { env: ctx.env, suspend: () => void ctx.stdin.pause() })),
        copy: (text) => copyText(text, { env: ctx.env, write: (sequence) => ctx.stdout.raw(sequence) }),
        search: searcher.search,
        quit: () => leave(ExitCode.ok),
      },
      location,
      { columns: renderer.width, rows: renderer.height },
    );
    renderer.on("render:error", ({ error }: { error: Error }) => fail(error));
    renderer.on("handler:error", ({ error }: { error: Error }) => fail(error));
    // Once the notes are on screen, so it delays neither them nor the first search.
    renderer.once("frame", () => setTimeout(searcher.warm, 0));
    root = createRoot(renderer);
    root.render(
      <Crash onError={fail}>
        <AppView app={app} theme={theme(ctx.ui.color)} onReady={screen.ready} onError={fail} />
      </Crash>,
    );
    return await Promise.race([left, screen.ended]);
  } finally {
    app?.close();
    root?.unmount();
    await screen.close();
    // Last, as it waits for a search that has begun.
    await searcher.close();
  }
}

/** The notes folder for the footer, with the home folder as `~`. Left out if it can't be worked out. */
async function folder(ctx: Context): Promise<string | undefined> {
  try {
    const { dir } = await resolveConfig(ctx.env, ctx.cwd);
    const home = ctx.env.HOME ?? ctx.env.USERPROFILE;
    return home && (dir === home || dir.startsWith(home + sep)) ? `~${dir.slice(home.length)}` : dir;
  } catch {
    return undefined;
  }
}
