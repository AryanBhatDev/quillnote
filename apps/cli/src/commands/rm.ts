import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { UsageError } from "../errors.js";
import { MARGIN, MAX_TITLE, truncate } from "../ui/format.js";
import type { Command } from "./command.js";
import { parseArgs } from "./parse.js";
import { idArgument, resolveNote } from "./resolve.js";
import { cleanUp } from "./trash.js";

export const rmCommand: Command = {
  name: "rm",
  usage: "rm <id>",
  summary: "Move a note to Trash, where it stays for 30 days",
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
    const store = await ctx.store();
    const note = resolveNote(store, id);

    if (!parsed.yes && ctx.interactive) {
      if (!(await (await import("../prompts/index.js")).confirmDelete(ctx.ui, truncate(note.title, MAX_TITLE)))) {
        ctx.stdout.line("Nothing deleted.");
        return 0;
      }
    } else if (!parsed.yes) {
      // Output on a terminal but answers piped in (e.g. `yes | quill rm k3f9a2`): read a plain y/N line.
      ctx.stdout.raw(`${MARGIN}Delete "${truncate(note.title, MAX_TITLE)}"? You can restore it for 30 days. (y/N) `);
      const answer = (await readLine(ctx.stdin)).trim().toLowerCase();
      if (answer !== "y" && answer !== "yes") {
        ctx.stdout.line("Nothing deleted.");
        return 0;
      }
    }

    store.trash([note.id]);
    ctx.stdout.success(`Deleted ${note.id}  ${note.title}`);
    ctx.stdout.line(ctx.stdout.style.dim(`It's in Trash for 30 days. Run quill trash restore ${note.id} to bring it back.`));
    cleanUp(store);
    return 0;
  },
};

/** The next line typed on stdin, or "" if it ends first. */
export async function readLine(stdin: Readable): Promise<string> {
  const lines = createInterface({ input: stdin, terminal: false });
  try {
    for await (const line of lines) return line;
    return "";
  } finally {
    lines.close();
  }
}
