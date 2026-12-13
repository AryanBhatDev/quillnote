import { editAndSave } from "../editor.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";
import { idArgument, resolveNote } from "./resolve.js";

export const editCommand: Command = {
  name: "edit",
  usage: "edit <id>",
  summary: "Open a note in your editor",
  examples: [
    { command: "quill edit k3f9a2", description: "Open the note in your editor" },
    { command: "EDITOR=nano quill edit k3f", description: "Use nano this once ($VISUAL, then $EDITOR, else vi)" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("edit", args, (y) => y);
    const store = ctx.store();
    const note = await resolveNote(store, idArgument("edit", parsed._));
    const result = await editAndSave(store, note, { env: ctx.env });
    if (result.changed) ctx.stdout.success(`Saved ${result.note.id}  ${result.note.title}`);
    else ctx.stdout.line(`No changes to ${note.id}; nothing saved.`);
    return 0;
  },
};
