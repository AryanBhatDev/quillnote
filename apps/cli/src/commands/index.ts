import type { Command } from "./command.js";
import { listCommand } from "./list.js";
import { newCommand } from "./new.js";
import { showCommand } from "./show.js";

/** Every subcommand, in the order help lists them. */
export const commands: Command[] = [newCommand, listCommand, showCommand];
