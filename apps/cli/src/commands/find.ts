import { UsageError } from "../errors.js";
import type { NoteSummary } from "../note.js";
import type { Context } from "../context.js";
import type { Range } from "../store/search-text.js";
import type { Style } from "../ui/format.js";
import type { Command } from "./command.js";
import { jsonOption, printJsonArray, printRows, withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";

export const findCommand: Command = {
  name: "find",
  usage: "find <text>",
  summary: "List notes containing some text",
  options: [
    { flags: "--ranked", description: "Best matches first, with the text around them; near spellings of titles count" },
    jsonOption("an array of notes"),
  ],
  examples: [
    { command: "quill find milk", description: "Notes with milk in the title, body or tags" },
    { command: "quill find milk --json", description: "The same, as JSON" },
    { command: "quill find --ranked oat grcries", description: "The best matches, in any order and with typos" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("find", args, (y) => withJson(y).option("ranked", { type: "boolean", default: false }));
    const text = parsed._.map(String).join(" ").trim();
    if (!text) throw new UsageError("What should quill look for?", "Give some text, e.g. quill find milk");

    if (parsed.ranked) return ranked(ctx, text, parsed.json);

    const matches = (await ctx.store()).containing(text);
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

/** The most useful matches rather than all of them, so there's an end to it. */
const MOST = 50;

async function ranked(ctx: Context, text: string, json: boolean): Promise<number> {
  const { stdout } = ctx;
  const store = await ctx.store();
  const hits = store.search(text, MOST);
  if (json) {
    stdout.raw(`${JSON.stringify(hits.map(({ note, match, excerpt }) => ({ ...note, match, excerpt: excerpt.text })), null, 2)}\n`);
    return 0;
  }
  if (hits.length === 0) {
    stdout.line(`Nothing matches "${text}".`);
    stdout.line("Try fewer words, or run quill list.");
  }
  for (const { note, excerpt } of hits) {
    printRows(stdout, [note]);
    // With a match only in the title or a tag, the start of the text says what the note is.
    if (excerpt.text) stdout.line(`        ${highlight(excerpt.text, excerpt.matches, stdout.style)}`);
  }
  return 0;
}

function highlight(text: string, matches: readonly Range[], style: Style): string {
  let out = "";
  let at = 0;
  for (const [start, end] of matches) {
    out += style.dim(text.slice(at, start)) + style.accent(text.slice(start, end));
    at = end;
  }
  return out + style.dim(text.slice(at));
}
