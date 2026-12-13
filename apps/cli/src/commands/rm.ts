import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { UsageError } from "../errors.js";
import { confirmDelete } from "../prompts/index.js";
import { MARGIN, MAX_TITLE, truncate } from "../ui/format.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";
import { idArgument, resolveNote } from "./resolve.js";

export const rmCommand: Command = {
  name: "rm",
  usage: "rm <id>",
  summary: "Delete a note",
  options: [{ flags: "-y, --yes", description: "Delete without asking first (needed in scripts)" }],
  examples: [
    { command: "quill rm k3f9a2", description: "Delete a note after confirming" },
    { command: "quill rm k3f9a2 --yes", description: "Delete without asking" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("rm", args, (y) =>
      y.option("yes", { alias: "y", type: "boolean", default: false }),
    );
    const id = idArgument("rm", parsed._);
    if (!parsed.yes && !ctx.isTTY) {
      throw new UsageError("quill rm needs --yes when it can't ask first.", `Run quill rm ${id} --yes to delete it.`);
    }
    const store = ctx.store();
    const note = await resolveNote(store, id);

    if (!parsed.yes && ctx.interactive) {
      if (!(await confirmDelete(ctx.ui, truncate(note.title, MAX_TITLE)))) {
        ctx.stdout.line("Nothing deleted.");
        return 0;
      }
    } else if (!parsed.yes) {
      // Output on a terminal but answers piped in (e.g. `yes | quill rm k3f9a2`): read a plain y/N line.
      ctx.stdout.raw(`${MARGIN}Delete "${truncate(note.title, MAX_TITLE)}"? It can't be undone. (y/N) `);
      const answer = (await readLine(ctx.stdin)).trim().toLowerCase();
      if (answer !== "y" && answer !== "yes") {
        ctx.stdout.line("Nothing deleted.");
        return 0;
      }
    }

    await store.remove(note.id);
    ctx.stdout.success(`Deleted ${note.id}  ${note.title}`);
    return 0;
  },
};

/** The next line typed on stdin, or "" if it ends first. */
async function readLine(stdin: Readable): Promise<string> {
  const lines = createInterface({ input: stdin, terminal: false });
  try {
    for await (const line of lines) return line;
    return "";
  } finally {
    lines.close();
  }
}
