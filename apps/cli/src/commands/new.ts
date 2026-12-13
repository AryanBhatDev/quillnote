import { UsageError } from "../errors.js";
import { noteFromText } from "../note.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";

export const newCommand: Command = {
  name: "new",
  usage: "new <text>",
  summary: "Save a note",
  examples: [{ command: 'quill new "Buy milk"', description: "Save a one-line note" }],

  async run(ctx, args) {
    const parsed = await parseArgs("new", args, (y) => y);
    const text = parsed._.map(String).join(" ");
    const input = noteFromText(text);
    if (!input.title) {
      throw new UsageError("A note needs some text.", 'Write it after the command, e.g. quill new "Buy milk"');
    }
    const note = await ctx.store().create(input);
    ctx.stdout.success(`Saved ${note.id}  ${note.title}`);
    return 0;
  },
};
