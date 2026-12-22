import type { Command } from "./commands/command.js";
import { columns, type Output } from "./ui/format.js";

type Group = readonly [heading: string, rows: string[]];

/** Each group is a heading with its rows indented one step; one blank line between groups. */
function groups(out: Output, list: readonly Group[]): void {
  list.forEach(([heading, rows], i) => {
    if (i > 0) out.line();
    out.line(out.style.bold(heading));
    for (const row of rows) out.line(`  ${row}`);
  });
}

const exampleRows = (out: Output, examples: Command["examples"]) =>
  columns(examples.map((e) => [e.command, out.style.dim(e.description)]));

export function printHelp(out: Output, commands: readonly Command[]): void {
  out.line("quill: notes in your terminal");
  out.line();
  groups(out, [
    ["Usage", columns([["quill", "Open your notes"], ["quill <command> [options]", "Run one command"], ["quill --classic", "Open the older notes view, while the new one is being finished"]])],
    [
      "In the notes view",
      columns([
        ["e or Enter", "Edit the selected note here. It's saved as you type"],
        ["Ctrl+T, Esc", "Edit its title, or stop editing"],
        ["E", "Edit it in your own editor ($VISUAL or $EDITOR)"],
      ]),
    ],
    ["Commands", columns(commands.map((c) => [c.usage, c.summary]))],
    ["Examples", exampleRows(out, commands.flatMap((c) => c.examples.slice(0, 1)))],
  ]);
  out.line();
  out.line("Run quill <command> --help for more on a command.");
}

export function printCommandHelp(out: Output, command: Command): void {
  out.line(`quill ${command.usage}`);
  out.line(command.summary);
  out.line();
  const options: Group[] = command.options?.length
    ? [["Options", columns(command.options.map((o) => [o.flags, o.description]))]]
    : [];
  groups(out, [...options, ["Examples", exampleRows(out, command.examples)]]);
}
