import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { quill, tempDir } from "./helpers.js";

/** A HOME whose config points at `~/Notes` in SQLite. */
async function sqliteHome() {
  const home = await tempDir();
  const dir = join(home, "Notes");
  await quill(["config", "--dir", dir, "--format", "sqlite"], { home });
  return { home, dir, db: join(dir, "notes.db") };
}

describe("the SQLite file", () => {
  it("is a notes table with tags as JSON text and a schema version", async () => {
    const { home, db } = await sqliteHome();
    await quill(["new", "Hello", "-t", "Work, home"], { home });

    const database = new DatabaseSync(db, { readOnly: true });
    const rows = database.prepare("SELECT title, body, tags FROM notes").all();
    const { user_version } = database.prepare("PRAGMA user_version").get() as { user_version: number };
    database.close();

    expect(rows).toEqual([{ title: "Hello", body: "", tags: '["work","home"]' }]);
    expect(user_version).toBe(1);
  });

  it("names the file when it's corrupt", async () => {
    const { home, dir, db } = await sqliteHome();
    await mkdir(dir, { recursive: true });
    await writeFile(db, "this is not a database, just some text that is long enough to have a header".repeat(10));

    const result = await quill(["list"], { home });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `  ✗ ${db} isn't a readable SQLite database.\n    Restore it from a backup, or move it away to start fresh.\n`,
    );
  });
});
