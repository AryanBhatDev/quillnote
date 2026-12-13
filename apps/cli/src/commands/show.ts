import { formatDate } from "../ui/format.js";
import type { Command } from "./command.js";
import { jsonOption, printJson, withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";
import { idArgument, resolveNote } from "./resolve.js";

export const showCommand: Command = {
  name: "show",
  usage: "show <id>",
  summary: "Print a whole note",
  options: [jsonOption("the note")],
  examples: [
    { command: "quill show k3f9a2", description: "Print the note with id k3f9a2" },
    { command: "quill show k3f --json", description: "The same note as JSON, by id prefix" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("show", args, withJson);
    const note = await resolveNote(ctx.store(), idArgument("show", parsed._));
    if (parsed.json) {
      printJson(ctx.stdout, note);
      return 0;
    }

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
