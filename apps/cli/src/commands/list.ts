import { normaliseTags } from "../note.js";
import type { Filter } from "../store/notes.js";
import type { Command } from "./command.js";
import { notebookAt } from "./notebook-path.js";
import { jsonOption, printJsonArray, printRows, withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";

/** How many notes count as recent. */
export const RECENT = 20;

export const listCommand: Command = {
  name: "list",
  usage: "list",
  summary: "List notes, most recently edited first",
  options: [
    { flags: "--tag <tag>", description: "Only notes with this tag or one under it, such as work/api under work" },
    { flags: "--notebook <notebook>", description: "Only notes in this notebook or one inside it" },
    { flags: "--favorites", description: "Only favorites" },
    { flags: "--pinned", description: "Only pinned notes" },
    { flags: "--archived", description: "Only archived notes, which are otherwise left out" },
    { flags: "--recent", description: `Only the ${RECENT} notes edited last` },
    { ...jsonOption("an array of notes"), description: `${jsonOption("an array of notes").description}. Archived notes are included, so a copy is complete` },
  ],
  examples: [
    { command: "quill list", description: "Show every note" },
    { command: "quill list --tag work", description: "Show notes tagged work" },
    { command: "quill list --json | jq '.[].title'", description: "Print every title with jq" },
  ],

  async run(ctx, args) {
    const flag = { type: "boolean", default: false } as const;
    const parsed = await parseArgs("list", args, (y) =>
      withJson(y)
        .option("tag", { type: "string", requiresArg: true })
        .option("notebook", { type: "string", requiresArg: true })
        .options({ favorites: flag, pinned: flag, archived: flag, recent: flag }),
    );
    const [typed] = normaliseTags(parsed.tag === undefined ? [] : [parsed.tag]);
    const store = await ctx.store();
    const tag = typed === undefined || store.hasTag(typed) ? typed : typed.replace(/^#(?=.)/, "").replace(/(?<=.)\/+$/, "");
    const filter: Filter = {
      ...(tag === undefined ? {} : { tag }),
      ...(parsed.notebook === undefined ? {} : { notebook: notebookAt(store, parsed.notebook).seq }),
      ...(parsed.favorites ? { favorite: true } : {}),
      ...(parsed.pinned ? { pinned: true } : {}),
      ...(parsed.archived ? { archived: true } : parsed.recent ? { archived: false } : {}),
      ...(parsed.recent ? { limit: RECENT } : {}),
    };
    if (parsed.json) {
      await printJsonArray(ctx.stdout, store.each(filter));
      return 0;
    }

    const notes = store.list({ archived: false, ...filter });
    const archived = parsed.archived ? 0 : store.count({ ...filter, archived: true });
    if (notes.length === 0 && (archived > 0 || Object.keys(filter).some((key) => key !== "tag"))) {
      ctx.stdout.line("No notes match.");
      if (archived === 0) ctx.stdout.line("Run quill list to see every note.");
    } else if (notes.length === 0 && tag !== undefined) {
      ctx.stdout.line(`No notes tagged "${tag}".`);
      ctx.stdout.line("Run quill list to see every note.");
    } else if (notes.length === 0) {
      ctx.stdout.line("No notes yet.");
      ctx.stdout.line(`Write your first with quill new "text".`);
    } else {
      printRows(ctx.stdout, notes);
    }
    if (archived > 0) {
      ctx.stdout.line(ctx.stdout.style.dim(`${archived} archived ${archived === 1 ? "note isn't" : "notes aren't"} shown. Add --archived to see ${archived === 1 ? "it" : "them"}.`));
    }
    return 0;
  },
};
