import { openDatabase } from "../../src/store/open.js";
import { STEPS } from "../../src/store/schema.js";

/** Upgrades the notes in `dir` to a made-up next version, slowly enough to be killed half way. Prints "upgrading" once it has started changing them. */
const [dir = ""] = process.argv.slice(2);
const slow = "WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 30000000) SELECT count(*) FROM n;";
const next = { version: 3, sql: `ALTER TABLE notes ADD COLUMN colour TEXT; UPDATE notes SET title = 'changed'; ${slow}` };
await Bun.write(Bun.stdout, "starting\n");
openDatabase(dir, false, [...STEPS, next])?.close();
await Bun.write(Bun.stdout, "done\n");
