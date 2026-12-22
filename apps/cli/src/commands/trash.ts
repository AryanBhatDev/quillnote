import type { Context } from "../context.js";
import { UsageError } from "../errors.js";
import type { ListedNote } from "../note.js";
import type { Notes } from "../store/notes.js";
import { counted, deleteForever } from "../store/trash.js";
import { MARGIN, MAX_TITLE, truncate } from "../ui/format.js";
import type { Command } from "./command.js";
import { printJson, printJsonArray, printRows, withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";
import { idArgument, openNote, resolveNote } from "./resolve.js";
import { readLine } from "./rm.js";

const TRASH = { trashed: true };

/** How long a command may spend on notes whose 30 days are over, after its own work is done. */
const CLEAN_MS = 100;

export const trashCommand: Command = {
  name: "trash",
  usage: "trash [action]",
  summary: "List, show, restore or delete forever the notes in Trash",
  options: [
    { flags: "show <id>", description: "Print a note that's in Trash" },
    { flags: "restore <id>", description: "Bring a note back, with its notebook, tags and links" },
    { flags: "delete <id>", description: "Delete one forever, after asking" },
    { flags: "empty", description: "Delete everything in Trash forever, after asking" },
    { flags: "-y, --yes", description: "Delete forever without asking (needed in scripts)" },
    { flags: "--json", description: "Print the notes, or the one shown, as JSON (the keys of quill list --json, and trashedAt)" },
  ],
  examples: [
    { command: "quill trash", description: "List the notes in Trash, the last deleted first" },
    { command: "quill trash restore k3f9a2", description: "Bring a note back" },
    { command: "quill trash empty", description: "Delete everything in Trash forever" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("trash", args, (y) => withJson(y).option("yes", { alias: "y", type: "boolean", default: false }));
    const [action, ...rest] = parsed._.map(String);
    const wanted = action === undefined || action === "empty" ? 0 : 1;
    if (action !== undefined && !["show", "restore", "delete", "empty"].includes(action)) {
      throw new UsageError(`Unknown action "${truncate(action, 40)}".`, "Use show, restore, delete or empty, or nothing to list the notes in Trash.");
    }
    if (rest.length > wanted) throw new UsageError(`quill trash ${action} takes ${wanted ? "one id" : "no id"}.`, "Run quill trash --help to see how it's used.");
    const id = wanted ? idArgument(`trash ${action}`, rest) : "";
    const store = await ctx.store();
    if (action === undefined) await list(ctx, store, parsed.json);
    else if (action === "show") {
      const note = openNote(store, id, TRASH);
      if (parsed.json) printJson(ctx.stdout, note);
      else await ctx.stdout.raw(`${note.title}\n${note.body ? `\n${note.body}\n` : ""}`);
    } else if (action === "restore") {
      const { id: found } = resolveNote(store, id, TRASH);
      store.restore([found]);
      const note = openNote(store, found);
      ctx.stdout.success(`Restored ${note.id}  ${note.title}`);
      ctx.stdout.line(`It's ${note.notebook ? `in ${note.notebook.path}` : "outside any notebook"}${note.archivedAt ? ", archived" : ""}.`);
    } else await forever(ctx, store, action === "empty" ? undefined : id, parsed.yes);
    cleanUp(store);
    return 0;
  },
};

async function list(ctx: Context, store: Notes, json: boolean): Promise<void> {
  if (json) return printJsonArray(ctx.stdout, store.each({ trashed: true }));
  const notes = store.list({ trashed: true });
  if (notes.length === 0) return ctx.stdout.line("Trash is empty.");
  // The date that matters here is when it was deleted.
  printRows(ctx.stdout, notes.map((note) => ({ ...note, updatedAt: note.trashedAt ?? note.updatedAt })));
  ctx.stdout.line(ctx.stdout.style.dim("With the date each was deleted. After 30 days they're deleted forever."));
}

/** Deletes one note forever, or without `id` everything that's in Trash now, but nothing put there after the question. */
async function forever(ctx: Context, store: Notes, id: string | undefined, yes: boolean): Promise<void> {
  const again = `quill trash ${id === undefined ? "empty" : `delete ${id}`}`;
  if (!yes && !ctx.isTTY) throw new UsageError(`${again} needs --yes when it can't ask first.`, `Run ${again} --yes to delete ${id === undefined ? "everything in Trash" : "it"} forever.`);
  const notes: Pick<ListedNote, "id" | "title">[] = id === undefined ? store.list({ trashed: true }) : [resolveNote(store, id, TRASH)];
  const [first] = notes;
  if (!first) return ctx.stdout.line("Trash is empty.");
  if (!yes) {
    ctx.stdout.raw(`${MARGIN}Delete ${id === undefined ? counted(notes.length) : `"${truncate(first.title, MAX_TITLE)}"`} forever? It can't be undone. (y/N) `);
    const answer = (await readLine(ctx.stdin)).trim().toLowerCase();
    if (answer !== "y" && answer !== "yes") return ctx.stdout.line("Nothing deleted.");
  }
  const deleted = await deleteForever(store, notes.map((note) => note.id));
  ctx.stdout.success(id === undefined ? `Deleted ${counted(deleted)} forever` : deleted ? `Deleted ${first.id}  ${first.title} forever` : `${first.id} wasn't in Trash any more. Nothing deleted.`);
}

/** Removes notes whose 30 days are over. What the user asked for is done, so a failure here isn't theirs to hear about: the next time tries again. */
export function cleanUp(store: Notes): void {
  try {
    store.cleanTrash(CLEAN_MS);
  } catch {
    // Tried again by the next command, or by the app.
  }
}
