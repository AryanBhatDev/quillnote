import yargs, { type Argv } from "yargs";
import { UsageError } from "../errors.js";

/**
 * Parses a command's arguments with yargs with strict options. Unknown flags and
 * missing arguments become a UsageError (exit 2) instead of yargs printing
 * its own output or exiting the process.
 */
export async function parseArgs<T>(command: string, args: string[], build: (y: Argv) => Argv<T>) {
  const base = yargs(args)
    .scriptName("quill")
    .exitProcess(false)
    .help(false)
    .version(false)
    .strictOptions()
    // Otherwise an id such as 5918e3 is read as 5918000, and a notebook 2025.10 becomes 2025.1.
    .parserConfiguration({ "camel-case-expansion": false, "parse-numbers": false, "parse-positional-numbers": false })
    .fail((message, error) => {
      // yargs reports some input mistakes as a YError instead of a message; anything else is a real bug.
      if (error && error.name !== "YError") throw error;
      throw new UsageError(reword(message ?? error.message), `Run quill ${command} --help to see how to use it.`);
    });
  return build(base).parseAsync();
}

const flag = (name: string) => (name.length === 1 ? `-${name}` : `--${name}`);

/** yargs' wording for the common mistakes, in quill's: name the flag as typed, end with a full stop. */
export function reword(message: string): string {
  const unknown = /^Unknown arguments?: (.+)$/.exec(message);
  if (unknown) {
    const names = unknown[1]!.split(", ").map(flag);
    return names.length === 1 ? `Unknown option ${names[0]}.` : `Unknown options ${names.join(", ")}.`;
  }
  const missing = /^Not enough arguments following: (.+)$/.exec(message);
  if (missing) return `${flag(missing[1]!)} needs a value.`;
  return message;
}
