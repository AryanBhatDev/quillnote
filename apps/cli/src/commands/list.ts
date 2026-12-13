import type { Note } from "../note.js";
import { displayWidth, padEnd, truncate } from "../ui/format.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";

/** Titles longer than this are cut with `…` so one long paste can't wreck the list. */
const MAX_TITLE = 50;

export const listCommand: Command = {
  name: "list",
  usage: "list",
  summary: "List notes, most recently edited first",
  examples: [{ command: "quill list", description: "Show every note" }],

  async run(ctx, args) {
    await parseArgs("list", args, (y) => y);
    const notes = await ctx.store().list();
    const { line, style } = ctx.stdout;

    if (notes.length === 0) {
      line("No notes yet.");
      line(`Write your first with quill new "text".`);
      return 0;
    }

    const titles = notes.map((note) => truncate(note.title, MAX_TITLE));
    const width = Math.max(...titles.map(displayWidth));
    notes.forEach((note, i) => {
      line(`${style.dim(note.id)}  ${padEnd(titles[i] ?? "", width)}  ${style.dim(formatDate(note))}`);
    });
    return 0;
  },
};

/** Local `YYYY-MM-DD HH:mm` of the last edit. */
function formatDate(note: Note): string {
  const d = new Date(note.updatedAt);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
