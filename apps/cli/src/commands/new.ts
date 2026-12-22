import type { Readable } from "node:stream";
import { UsageError } from "../errors.js";
import { noteFromText } from "../note.js";
import type { Notes } from "../store/notes.js";
import type { Command } from "./command.js";
import { notebookAt } from "./notebook-path.js";
import { parseArgs } from "./parse.js";

export const newCommand: Command = {
  name: "new",
  usage: "new [text]",
  summary: "Save a note",
  options: [
    { flags: "-t, --tags <tags>", description: "Comma-separated tags; can be repeated" },
    { flags: "-n, --notebook <notebook>", description: "The notebook it goes in, such as Work/API" },
  ],
  examples: [
    { command: 'quill new "Buy milk"', description: "Save a one-line note" },
    { command: 'quill new "Call mum" -t family,phone', description: "Save a tagged note" },
    { command: 'make 2>&1 | quill new "Build log"', description: "Save piped output as the body" },
    { command: "pbpaste | quill new", description: "Save piped text; its first line is the title" },
  ],

  async run(ctx, args) {
    const parsed = await parseArgs("new", args, (y) =>
      y.option("tags", { alias: "t", type: "string", array: true, requiresArg: true, default: [] as string[] })
        .option("notebook", { alias: "n", type: "string", requiresArg: true }),
    );
    const notebookIn = (store: Notes) => (parsed.notebook === undefined ? null : notebookAt(store, parsed.notebook).seq);
    const text = parsed._.map(String).join(" ");
    const tags = parsed.tags.map(String);

    // No text and someone at the keyboard: ask for the note. The store opens first so setup comes before writing.
    if (!text.trim() && ctx.interactive) {
      const store = await ctx.store();
      store.check();
      const notebook = notebookIn(store);
      const draft = await (await import("../prompts/index.js")).askForNote(ctx.ui);
      const note = store.create({ ...draft, tags, notebook });
      ctx.stdout.success(`Saved ${note.id}  ${note.title}`);
      return 0;
    }

    const piped = await readPiped(ctx.stdin);

    // Text on the command line is the title (plus any lines after it); piped input is the body.
    // With no text, the piped input is the whole note.
    const input = text.trim() ? noteFromText(text) : noteFromText(piped);
    if (text.trim() && piped.trim()) input.body = [input.body, piped.trim()].filter(Boolean).join("\n\n");
    if (!input.title) {
      throw new UsageError("A note needs some text.", 'Write it after the command, e.g. quill new "Buy milk"');
    }

    const store = await ctx.store();
    const note = store.create({ ...input, tags, notebook: notebookIn(store) });
    ctx.stdout.success(`Saved ${note.id}  ${note.title}`);
    return 0;
  },
};

/** Everything piped into stdin, or "" when stdin is a terminal (nothing to wait for). */
async function readPiped(stdin: Readable): Promise<string> {
  if ((stdin as Readable & { isTTY?: boolean }).isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of stdin) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  return Buffer.concat(chunks).toString("utf8");
}
