import { editAndSave } from "../editor.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";
import { idArgument, openNote } from "./resolve.js";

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
    const store = await ctx.store();
    const note = openNote(store, idArgument("edit", parsed._));
    const result = await editAndSave(store, note, { env: ctx.env });
    if (result.changed) ctx.stdout.success(`Saved ${result.note.id}  ${result.note.title}`);
    if (result.conflict === "deleted") ctx.stdout.line(`${note.id} was deleted while you were editing. Your text is in a new note, ${result.note.id}.`);
    if (result.conflict === "changed") ctx.stdout.line(`${note.id} changed while you were editing. It was left as it is, and your text is in ${result.note.id}.`);
    if (!result.changed) ctx.stdout.line(`No changes to ${note.id}; nothing saved.`);
    return 0;
  },
};
