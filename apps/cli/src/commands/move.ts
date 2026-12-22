import { UsageError } from "../errors.js";
import type { Command } from "./command.js";
import { notebookAt, TOP } from "./notebook-path.js";
import { parseArgs } from "./parse.js";
import { idArgument, resolveNote } from "./resolve.js";

export const moveCommand: Command = {
  name: "move",
  usage: "move <id> <notebook>",
  summary: "Move a note to a notebook",
  examples: [
    { command: "quill move k3f9a2 Work/API", description: "Move a note to the notebook API in Work" },
    { command: "quill move k3f9a2 /", description: "Take a note out of its notebook" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("move", args, (y) => y);
    const id = idArgument("move", parsed._);
    const path = parsed._.slice(1).map(String).join(" ");
    if (!path.trim()) throw new UsageError("Move it where? Give a notebook.", `e.g. quill move ${id} Work, or quill move ${id} / to take it out of its notebook.`);
    const store = await ctx.store();
    const note = resolveNote(store, id);
    const notebook = path.trim() === TOP ? undefined : notebookAt(store, path);
    store.moveNotes([note.id], notebook?.seq ?? null);
    ctx.stdout.success(notebook ? `Moved ${note.id} to ${notebook.path}` : `Moved ${note.id} out of its notebook`);
    return 0;
  },
};
