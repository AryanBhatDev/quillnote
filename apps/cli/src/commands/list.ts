import { normaliseTags } from "../note.js";
import type { Command } from "./command.js";
import { jsonOption, printJson, printRows, withJson } from "./notes-output.js";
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
    const all = await ctx.store().list();
    const notes = tag === undefined ? all : all.filter((note) => note.tags.includes(tag));

    if (parsed.json) {
      printJson(ctx.stdout, notes);
    } else if (notes.length === 0 && tag !== undefined) {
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
