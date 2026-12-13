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
    .parserConfiguration({ "camel-case-expansion": false })
    .fail((message, error) => {
      if (error) throw error;
      throw new UsageError(message, `Run quill ${command} --help to see how to use it.`);
    });
  return build(base).parseAsync();
}
