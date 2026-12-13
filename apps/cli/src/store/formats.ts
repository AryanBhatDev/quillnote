import { join } from "node:path";
import { type Format, SQLITE_FILE } from "../config.js";
import { JSON_FILE, jsonStore } from "./json.js";
import { sqliteStore } from "./sqlite.js";
import type { Store } from "./store.js";

/** The store for `format` in `dir`. */
export const storeFor = (format: Format, dir: string): Store =>
  format === "sqlite" ? sqliteStore(dir) : jsonStore(dir);

/** The notes file a format keeps in `dir`. */
export const notesFile = (format: Format, dir: string): string =>
  join(dir, format === "sqlite" ? SQLITE_FILE : JSON_FILE);
