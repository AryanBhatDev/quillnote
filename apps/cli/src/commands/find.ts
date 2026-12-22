import { UsageError } from "../errors.js";
import type { Note, NoteSummary, Placement } from "../note.js";
import type { Command } from "./command.js";
import { jsonOption, printJsonArray, printRows, withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";

/** Exact, case-insensitive substring match across title, body and tags. */
const contains = (note: Note, text: string) =>
  [note.title, note.body, ...note.tags].some((field) => field.toLowerCase().includes(text));

function* matching(notes: Iterable<Note & Placement>, text: string): Generator<Note & Placement> {
  for (const note of notes) if (contains(note, text)) yield note;
}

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

    const matches = matching((await ctx.store()).each(), text.toLowerCase());
    if (parsed.json) {
      await printJsonArray(ctx.stdout, matches);
      return 0;
    }

    const notes: NoteSummary[] = [];
    for (const { body: _, ...note } of matches) notes.push(note);
    if (notes.length === 0) {
      ctx.stdout.line(`No notes contain "${text}".`);
      ctx.stdout.line("Search is exact: try fewer letters, or run quill list.");
    } else {
      printRows(ctx.stdout, notes);
    }
    return 0;
  },
};
