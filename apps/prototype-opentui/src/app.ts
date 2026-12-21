// PROTOTYPE, throwaway (#33). Start-up shared by both views.
import { type CliRenderer, createCliRenderer } from "@opentui/core";
import { importNotes, openDb } from "./db.ts";
import { Model } from "./model.ts";
import { mark, trace, writeTrace } from "./trace.ts";

export async function start(view: (renderer: CliRenderer, model: Model) => void): Promise<void> {
  mark("code loaded");
  const [command, from, to] = process.argv.slice(2);
  if (command === "import") return importNotes(from!, to!);
  const path = process.env.QUILL_DB;
  if (!path) {
    console.error("PROTOTYPE. Set QUILL_DB to a file made with: import <0.2 notes.db> <new file>");
    process.exit(2);
  }
  const db = openDb(path);
  const model = new Model(db, Math.max(1, (process.stdout.rows || 24) - 2));
  mark("notes read");
  const renderer = await createCliRenderer({ exitOnCtrlC: false, maxFps: 120, consoleMode: "disabled", useMouse: true });
  mark("renderer ready");
  trace(renderer);
  model.onQuit = () => {
    writeTrace();
    renderer.destroy();
    void renderer.closed.then(() => {
      db.close();
      process.exit(0);
    });
  };
  view(renderer, model);
  mark("view built");
}
