import { openDatabase } from "../../src/store/open.js";
import { STEPS } from "../../src/store/schema.js";

/** A newer quill upgrading the notes in `dir`. */
openDatabase(process.argv[2] ?? "", false, [...STEPS, { version: 3, sql: "ALTER TABLE notes ADD COLUMN colour TEXT;" }])?.close();
