/** @jsxImportSource @opentui/react */
import { sep } from "node:path";
import { createRoot } from "@opentui/react";
import { copyText, readClipboard } from "../clipboard.js";
import { resolveConfig } from "../config.js";
import type { Context } from "../context.js";
import { editAndSave } from "../editor.js";
import { ExitCode } from "../errors.js";
import { openSaver } from "../store/saver.js";
import type { Ui } from "../ui/kit/index.js";
import { openSearcher } from "../store/searcher.js";
import { App } from "./app.js";
import { rescue, rescued } from "./rescue.js";
import { type OpenScreen, openScreen } from "./screen.js";
import { theme } from "./theme.js";
import { AppView, Crash } from "./view.js";

/** Trash is cleaned once the start is long over, then a few times a day while quill stays open. */
const CLEAN_AFTER_MS = 5_000;
const CLEAN_EVERY_MS = 6 * 3_600_000;

/**
 * `quill` with no arguments on a terminal: notebooks, notes and the selected
 * note side by side. The notes are opened first, so a problem with them is a
 * normal two-line error. However this ends, the terminal is given back first.
 */
export async function openApp(ctx: Context, open: OpenScreen = openScreen): Promise<number> {
  const store = await ctx.store();
  store.check();
  const { dir } = await resolveConfig(ctx.env, ctx.cwd);
  const saver = openSaver(dir);
  const searcher = openSearcher(dir);
  const kept: string[] = [];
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
  let cleaning: ReturnType<typeof setTimeout> | undefined;
  try {
    app = new App(
      store,
      saver,
      {
        askForNote: (draft) => lend(async () => (await import("../prompts/index.js")).askForNote(ui, draft)),
        confirmDelete: (note) => lend(async () => (await import("../prompts/index.js")).confirmDelete(ui, note.title)),
        // The stream would go on reading, and take the editor's keys.
        confirmForever: (question) => lend(async () => (await import("../prompts/index.js")).confirmForever(ui, question)),
        edit: (note) => lend(() => editAndSave(store, note, { env: ctx.env, suspend: () => void ctx.stdin.pause() })),
        copy: (text) => copyText(text, { env: ctx.env, write: (sequence) => ctx.stdout.raw(sequence) }),
        search: searcher.search,
        readClipboard: () => readClipboard(ctx.env),
        rescue: (note) => rescue(ctx.env, note),
        quit: (files) => {
          kept.push(...files);
          leave(ExitCode.ok);
        },
      },
      shown(ctx, dir),
      { columns: renderer.width, rows: renderer.height },
    );
    renderer.on("render:error", ({ error }: { error: Error }) => fail(error));
    renderer.on("handler:error", ({ error }: { error: Error }) => fail(error));
    // Once the notes are on screen, so it delays neither them nor the first search.
    renderer.once("frame", () => setTimeout(searcher.warm, 0));
    const opened = app;
    const drawn = (root = createRoot(renderer));
    const draw = () =>
      drawn.render(
        <Crash onError={fail}>
          <AppView app={opened} theme={theme(ctx.ui.color, renderer.themeMode === "light")} onReady={screen.ready} onError={fail} />
        </Crash>,
      );
    draw();
    // The terminal tells its background a moment after the start, and again when it changes.
    renderer.on("theme_mode", draw);
    void rescued(ctx.env).then((files) => opened.remindOf(files.map((file) => shown(ctx, file))));
    const clean = async () => {
      if (opened.trashed > 0 && (await saver.clean()) > 0) opened.trashCleaned();
      cleaning = setTimeout(clean, CLEAN_EVERY_MS);
    };
    cleaning = setTimeout(clean, CLEAN_AFTER_MS);
    return await Promise.race([left, screen.ended]);
  } finally {
    clearTimeout(cleaning);
    // First, because the text area has the newest text.
    const { files = [], failure } = (await app?.finish().catch((error: unknown) => ({ files: [], failure: error }))) ?? {};
    kept.push(...files);
    app?.close();
    root?.unmount();
    await screen.close();
    await Promise.all([saver.close(), searcher.close()]);
    for (const file of kept) ctx.stderr.failure("Your last changes couldn't be saved to the note.", `They're in ${file}.`);
    if (failure) ctx.stderr.failure("Your last changes couldn't be saved.", `Writing them to a file failed too: ${String(failure)}`);
  }
}

/** A path for the screen, with the home folder as `~`. */
function shown(ctx: Context, dir: string): string {
  const home = ctx.env.HOME ?? ctx.env.USERPROFILE;
  return home && (dir === home || dir.startsWith(home + sep)) ? `~${dir.slice(home.length)}` : dir;
}
