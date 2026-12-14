import { UsageError } from "../errors.js";
import type { Note } from "../note.js";
import type { Command } from "./command.js";
import { jsonOption, printJson, printRows, withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";

/** Exact, case-insensitive substring match across title, body and tags. */
const contains = (note: Note, text: string) =>
  [note.title, note.body, ...note.tags].some((field) => field.toLowerCase().includes(text));

export const findCommand: Command = {
  name: "find",
  usage: "find <text>",
  summary: "List notes containing some text",
  options: [jsonOption("an array of notes")],
  examples: [
    { command: "quill find milk", description: "Notes with milk in the title, body or tags" },
    { command: "quill find milk --json", description: "The same, as JSON" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("find", args, withJson);
    const text = parsed._.map(String).join(" ").trim();
    if (!text) throw new UsageError("What should quill look for?", "Give some text, e.g. quill find milk");

    const needle = text.toLowerCase();
    const notes = (await ctx.store().list()).filter((note) => contains(note, needle));

    if (parsed.json) {
      printJson(ctx.stdout, notes);
    } else if (notes.length === 0) {
      ctx.stdout.line(`No notes contain "${text}".`);
      ctx.stdout.line("Search is exact: try fewer letters, or run quill list.");
    } else {
      printRows(ctx.stdout, notes);
    }
    return 0;
  },
};
