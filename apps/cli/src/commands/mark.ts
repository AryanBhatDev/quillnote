import type { Marks } from "../store/notes.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";
import { idArgument, resolveNote } from "./resolve.js";

/** A command that sets one mark on a note, and clears it with --undo. */
const mark = (name: string, summary: string, undo: string, set: Marks, clear: Marks, done: string, undone: string): Command => ({
  name,
  usage: `${name} <id>`,
  summary,
  options: [{ flags: "--undo", description: undo }],
  examples: [
    { command: `quill ${name} k3f9a2`, description: summary },
    { command: `quill ${name} k3f9a2 --undo`, description: undo },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs(name, args, (y) => y.option("undo", { type: "boolean", default: false }));
    const id = idArgument(name, parsed._);
    const store = await ctx.store();
    const note = resolveNote(store, id);
    store.mark([note.id], parsed.undo ? clear : set);
    ctx.stdout.success(`${parsed.undo ? undone : done} ${note.id}  ${note.title}`);
    return 0;
  },
});

export const favoriteCommand = mark("favorite", "Add a note to your favorites", "Take it off your favorites", { favorite: true }, { favorite: false }, "Added to favorites:", "Not a favorite any more:");
export const pinCommand = mark("pin", "Keep a note at the top of its list in the app", "Stop keeping it at the top", { pinned: true }, { pinned: false }, "Pinned", "Unpinned");
export const archiveCommand = mark("archive", "Put a note away without deleting it", "Bring it back", { archived: true }, { archived: false }, "Archived", "Brought back");
