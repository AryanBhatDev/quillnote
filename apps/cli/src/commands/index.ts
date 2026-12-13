import type { Command } from "./command.js";
import { configCommand } from "./config.js";
import { listCommand } from "./list.js";
import { newCommand } from "./new.js";

/** Every subcommand, in the order help lists them. */
export const commands: Command[] = [newCommand, listCommand, configCommand];
