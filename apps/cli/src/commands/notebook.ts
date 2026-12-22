import type { Context } from "../context.js";
import { UsageError } from "../errors.js";
import type { NotebookContents, Notes } from "../store/notes.js";
import { columns, MARGIN, MAX_TITLE, truncate } from "../ui/format.js";
import type { Command } from "./command.js";
import { notebookAt, placeAt } from "./notebook-path.js";
import { withJson } from "./notes-output.js";
import { parseArgs } from "./parse.js";
import { readLine } from "./rm.js";

/** Deeper notebooks are listed at this depth, so their names stay on the screen. */
const DEEPEST = 10;

export const notebookCommand: Command = {
  name: "notebook",
  usage: "notebook [action]",
  summary: "List, create, rename, move or delete notebooks",
  options: [
    { flags: "new <notebook>", description: "Create one. Work/API is API inside Work" },
    { flags: "rename <notebook> <name>", description: "Rename one" },
    { flags: "move <notebook> <into>", description: "Put one inside another, or / for none" },
    { flags: "rm <notebook>", description: "Delete one. What it holds moves one level up" },
    { flags: "-y, --yes", description: "Delete without asking first (needed in scripts)" },
    { flags: "--json", description: "Print every notebook as JSON (keys: notebook, notes)" },
  ],
  examples: [
    { command: "quill notebook", description: "List notebooks, with how many notes each holds" },
    { command: "quill notebook new Work/API", description: "Create API inside Work" },
    { command: 'quill notebook rename Work/API "Public API"', description: "Rename it" },
    { command: "quill notebook move Work/API Archive", description: "Move it, with its notes, into Archive" },
    { command: "quill notebook rm Work", description: "Delete Work and keep its notes" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("notebook", args, (y) => withJson(y).option("yes", { alias: "y", type: "boolean", default: false }));
    const [action, path, to, ...rest] = parsed._.map(String);
    if (action === undefined) return list(ctx, parsed.json);
    const wanted = { new: 1, rename: 2, move: 2, rm: 1 }[action];
    if (wanted === undefined) throw new UsageError(`Unknown action "${truncate(action, 40)}".`, "Use new, rename, move or rm, or nothing to list notebooks.");
    if ([path, to].filter((value) => value !== undefined).length + rest.length !== wanted) {
      throw new UsageError(`quill notebook ${action} needs ${wanted === 1 ? "one notebook" : "a notebook and where or what it becomes"}.`, 'Put a name with spaces in quotes, e.g. "Work/Public API".');
    }
    const store = await ctx.store();
    if (action === "rm") return remove(ctx, store, path!, parsed.yes);
    if (action === "new") {
      const slash = path!.lastIndexOf("/");
      const seq = store.createNotebook(path!.slice(slash + 1), slash === -1 ? null : notebookAt(store, path!.slice(0, slash)).seq);
      ctx.stdout.success(`Created ${pathOf(store, seq)}`);
      return 0;
    }
    const notebook = notebookAt(store, path!);
    if (action === "rename") store.renameNotebook(notebook.seq, to!);
    else store.moveNotebook(notebook.seq, placeAt(store, to!));
    ctx.stdout.success(`${notebook.path} is now ${pathOf(store, notebook.seq)}`);
    return 0;
  },
};

const pathOf = (store: Notes, seq: number) => store.notebooks().find((notebook) => notebook.seq === seq)?.path ?? "";

async function list(ctx: Context, json: boolean): Promise<number> {
  const all = (await ctx.store()).notebooks();
  if (json) {
    await ctx.stdout.raw(`${JSON.stringify(all.map(({ path, notes }) => ({ notebook: path, notes })), null, 2)}\n`);
  } else if (all.length === 0) {
    ctx.stdout.line("No notebooks yet. Create one with quill notebook new Work.");
  } else {
    const rows = all.map(({ name, depth, notes }) => ["  ".repeat(Math.min(depth, DEEPEST)) + truncate(name, MAX_TITLE), String(notes)] as [string, string]);
    for (const row of columns(rows)) ctx.stdout.line(row);
  }
  return 0;
}

async function remove(ctx: Context, store: Notes, path: string, yes: boolean): Promise<number> {
  const notebook = notebookAt(store, path);
  const held = store.notebookContents(notebook.seq);
  const slash = notebook.path.lastIndexOf("/");
  const above = slash === -1 ? "outside any notebook" : `to ${notebook.path.slice(0, slash)}`;
  if (!yes && held.notes + held.notebooks > 0) {
    if (!ctx.isTTY) {
      throw new UsageError(`"${notebook.path}" holds ${describe(held)}, which would move ${above}.`, `Run quill notebook rm "${notebook.path}" --yes to delete it.`);
    }
    ctx.stdout.raw(`${MARGIN}Delete the notebook "${notebook.path}"? Its ${describe(held)} will move ${above}. (y/N) `);
    const answer = (await readLine(ctx.stdin)).trim().toLowerCase();
    if (answer !== "y" && answer !== "yes") {
      ctx.stdout.line("Nothing deleted.");
      return 0;
    }
  }
  const done = store.removeNotebook(notebook.seq);
  ctx.stdout.success(`Deleted ${notebook.path}`);
  if (done.notes + done.notebooks > 0) ctx.stdout.line(`${describe(done)} moved ${done.to === null ? "outside any notebook" : `to ${done.to}`}.`);
  for (const { from, to } of done.renamed) ctx.stdout.line(`"${from}" is now "${to}", because that name was taken.`);
  return 0;
}

const count = (n: number, what: string) => (n ? [`${n} ${what}${n === 1 ? "" : "s"}`] : []);
const describe = ({ notes, notebooks }: NotebookContents) => [...count(notes, "note"), ...count(notebooks, "notebook")].join(" and ");
