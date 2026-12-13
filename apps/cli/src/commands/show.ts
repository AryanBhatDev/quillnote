import { formatDate } from "../ui/format.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";
import { idArgument, resolveNote } from "./resolve.js";

export const showCommand: Command = {
  name: "show",
  usage: "show <id>",
  summary: "Print a whole note",
  examples: [{ command: "quill show k3f9a2", description: "Print the note with id k3f9a2" }],

  async run(ctx, args) {
    const parsed = await parseArgs("show", args, (y) => y);
    const note = await resolveNote(ctx.store(), idArgument("show", parsed._));
    const { line, style } = ctx.stdout;

    const meta = [note.id, ...(note.tags.length ? [note.tags.join(", ")] : []), `edited ${formatDate(note.updatedAt)}`];
    line(note.title);
    line(style.dim(meta.join(" · ")));
    if (note.body) {
      line();
      for (const text of note.body.split(/\r?\n/)) line(text);
    }
    return 0;
  },
};
