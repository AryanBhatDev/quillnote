import type { Command } from "./command.js";
import { configCommand } from "./config.js";
import { editCommand } from "./edit.js";
import { findCommand } from "./find.js";
import { listCommand } from "./list.js";
import { migrateCommand } from "./migrate.js";
import { archiveCommand, favoriteCommand, pinCommand } from "./mark.js";
import { moveCommand } from "./move.js";
import { newCommand } from "./new.js";
import { notebookCommand } from "./notebook.js";
import { rmCommand } from "./rm.js";
import { showCommand } from "./show.js";
import { tagCommand } from "./tag.js";
import { trashCommand } from "./trash.js";

/** Every subcommand, in the order help lists them. */
export const commands: Command[] = [
  newCommand,
  listCommand,
  findCommand,
  showCommand,
  editCommand,
  rmCommand,
  trashCommand,
  moveCommand,
  tagCommand,
  favoriteCommand,
  pinCommand,
  archiveCommand,
  notebookCommand,
  configCommand,
  migrateCommand,
];
