import { normaliseTags } from "../note.js";
import type { Command } from "./command.js";
import { jsonOption, printJsonArray, printRows, withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";

export const listCommand: Command = {
  name: "list",
  usage: "list",
  summary: "List notes, most recently edited first",
  options: [{ flags: "--tag <tag>", description: "Only notes with this tag" }, jsonOption("an array of notes")],
  examples: [
    { command: "quill list", description: "Show every note" },
    { command: "quill list --tag work", description: "Show notes tagged work" },
    { command: "quill list --json | jq '.[].title'", description: "Print every title with jq" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("list", args, (y) => withJson(y).option("tag", { type: "string", requiresArg: true }));
    const [tag] = normaliseTags(parsed.tag === undefined ? [] : [parsed.tag]);
    const store = await ctx.store();
    const filter = tag === undefined ? {} : { tag };
    if (parsed.json) {
      await printJsonArray(ctx.stdout, store.each(filter));
      return 0;
    }

    const notes = store.list(filter);
    if (notes.length === 0 && tag !== undefined) {
      ctx.stdout.line(`No notes tagged "${tag}".`);
      ctx.stdout.line("Run quill list to see every note.");
    } else if (notes.length === 0) {
      ctx.stdout.line("No notes yet.");
      ctx.stdout.line(`Write your first with quill new "text".`);
    } else {
      printRows(ctx.stdout, notes);
    }
    return 0;
  },
};
