import type { Command } from "./command.js";
import { configCommand } from "./config.js";
import { editCommand } from "./edit.js";
import { findCommand } from "./find.js";
import { listCommand } from "./list.js";
import { migrateCommand } from "./migrate.js";
import { newCommand } from "./new.js";
import { rmCommand } from "./rm.js";
import { showCommand } from "./show.js";

/** Every subcommand, in the order help lists them. */
export const commands: Command[] = [
  newCommand,
  listCommand,
  findCommand,
  showCommand,
  editCommand,
  rmCommand,
  configCommand,
  migrateCommand,
];
