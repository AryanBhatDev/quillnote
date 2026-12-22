/** @jsxImportSource @opentui/react */
import { mkdtemp, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, sep } from "node:path";
import { createRoot } from "@opentui/react";
import { copyText, readClipboard } from "../clipboard.js";
import { resolveConfig } from "../config.js";
import type { Context } from "../context.js";
import { editAndSave, toEditorText } from "../editor.js";
import { ExitCode } from "../errors.js";
import type { OpenNote } from "../store/notes.js";
import { openSaver } from "../store/saver.js";
import type { Ui } from "../ui/kit/index.js";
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
  const { dir } = await resolveConfig(ctx.env, ctx.cwd);
  const saver = openSaver(dir);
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
  try {
    app = new App(
      store,
      saver,
      {
        askForNote: (draft) => lend(async () => (await import("../prompts/index.js")).askForNote(ui, draft)),
        confirmDelete: (note) => lend(async () => (await import("../prompts/index.js")).confirmDelete(ui, note.title)),
        // The stream would go on reading, and take the editor's keys.
        edit: (note) => lend(() => editAndSave(store, note, { env: ctx.env, suspend: () => void ctx.stdin.pause() })),
        copy: (text) => copyText(text, { env: ctx.env, write: (sequence) => ctx.stdout.raw(sequence) }),
        readClipboard: () => readClipboard(ctx.env),
        rescue: (note) => rescue(ctx, note),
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
    root = createRoot(renderer);
    root.render(
      <Crash onError={fail}>
        <AppView app={app} theme={theme(ctx.ui.color)} onReady={screen.ready} onError={fail} />
      </Crash>,
    );
    return await Promise.race([left, screen.ended]);
  } finally {
    // First, because the text area has the newest text.
    const failure = await app?.finish().then((files) => void kept.push(...files), (error: unknown) => error);
    app?.close();
    root?.unmount();
    await screen.close();
    await saver.close();
    for (const file of kept) ctx.stderr.failure("Your last changes couldn't be saved to the note.", `They're in ${file}.`);
    if (failure) ctx.stderr.failure("Your last changes couldn't be saved.", `Writing them to a file failed too: ${String(failure)}`);
  }
}

/** The notes folder for the footer, with the home folder as `~`. */
function shown(ctx: Context, dir: string): string {
  const home = ctx.env.HOME ?? ctx.env.USERPROFILE;
  return home && (dir === home || dir.startsWith(home + sep)) ? `~${dir.slice(home.length)}` : dir;
}

/** Writes a note that can't be saved to a file of its own, away from the notes, which may be on a full or read-only disk. */
async function rescue(ctx: Context, note: OpenNote): Promise<string> {
  const write = async (folder: string) => {
    const file = join(await mkdtemp(join(folder, "quill-unsaved-")), `${note.id}.md`);
    await writeFile(file, toEditorText(note), { mode: 0o600, flush: true });
    return file;
  };
  return write(ctx.env.TMPDIR || tmpdir()).catch(() => write(ctx.env.HOME || homedir()));
}
