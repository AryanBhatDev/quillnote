import { UsageError } from "../errors.js";
import { normaliseTags } from "../note.js";
import { MAX_TITLE, truncate } from "../ui/format.js";
import type { Command } from "./command.js";
import { withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";
import { idArgument, openNote } from "./resolve.js";

export const tagCommand: Command = {
  name: "tag",
  usage: "tag [id] [tags]",
  summary: "Tag a note, or list every tag",
  options: [
    { flags: "--remove", description: "Take these tags off instead" },
    { flags: "--json", description: "Print every tag as JSON (keys: tag, notes)" },
  ],
  examples: [
    { command: "quill tag", description: "List every tag, with how many notes have it or one under it" },
    { command: "quill tag k3f9a2 work/api,later", description: "Add two tags to a note" },
    { command: "quill tag k3f9a2 later --remove", description: "Take a tag off" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("tag", args, (y) => withJson(y).option("remove", { type: "boolean", default: false }));
    const { stdout } = ctx;
    if (parsed._.length === 0) {
      const tags = (await ctx.store()).tags();
      if (parsed.json) await stdout.raw(`${JSON.stringify(tags, null, 2)}\n`);
      else if (tags.length === 0) stdout.line("No tags yet. Add one with quill tag <id> <tag>.");
      else for (const { tag, notes } of tags) stdout.line(`${truncate(tag, MAX_TITLE)}  ${stdout.style.dim(String(notes))}`);
      return 0;
    }

    const id = idArgument("tag", parsed._);
    const typed = normaliseTags([parsed._.slice(1).map(String).join(" ")]);
    if (typed.length === 0) throw new UsageError("Which tags?", `e.g. quill tag ${id} work/api,later`);
    const store = await ctx.store();
    const note = openNote(store, id);
    const tags = parsed.remove ? note.tags.filter((tag) => !typed.includes(tag)) : normaliseTags([...note.tags, ...typed]);
    if (tags.length === note.tags.length) {
      stdout.line(`${note.id} ${parsed.remove ? "doesn't have" : "already has"} ${typed.length === 1 ? "that tag" : "those tags"}, so nothing changed.`);
      return 0;
    }
    const saved = store.update(note.id, note.revision, { title: note.title, body: note.body, tags });
    if (!saved) throw new UsageError(`The note ${note.id} was just deleted by another program.`, "Nothing was changed.");
    // Another program saved between the read and the write: the new note has these tags, the first one its own.
    if (saved.conflict) stdout.line(`The note had just been changed elsewhere, so ${saved.note.id} is a copy with these tags.`);
    stdout.success(`${saved.note.id}  ${tags.length ? tags.join(", ") : "no tags"}`);
    return 0;
  },
};
