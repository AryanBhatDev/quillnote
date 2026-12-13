import type { Command } from "./command.js";
import { jsonOption, printJson, printRows, withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";

export const listCommand: Command = {
  name: "list",
  usage: "list",
  summary: "List notes, most recently edited first",
  options: [jsonOption("an array of notes")],
  examples: [
    { command: "quill list", description: "Show every note" },
    { command: "quill list --json | jq '.[].title'", description: "Print every title with jq" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("list", args, withJson);
    const notes = await ctx.store().list();

    if (parsed.json) {
      printJson(ctx.stdout, notes);
    } else if (notes.length === 0) {
      ctx.stdout.line("No notes yet.");
      ctx.stdout.line(`Write your first with quill new "text".`);
    } else {
      printRows(ctx.stdout, notes);
    }
    return 0;
  },
};
