import { Database, type SQLQueryBindings, type Statement } from "bun:sqlite";

/**
 * The only file that knows which SQLite this is.
 *
 * On Linux, Bun has SQLite built in. On macOS, `bun:sqlite` and `node:sqlite`
 * both load the system's /usr/lib/libsqlite3.dylib, so the version depends on
 * the user's macOS. Bun 1.5.0 runs on macOS 13 and later, which has SQLite
 * 3.39, so nothing in this folder may need a newer one. That rules out, for
 * example, FTS5's contentless_delete and secure-delete, and JSONB. It allows
 * STRICT, RETURNING, VACUUM INTO and external-content FTS5 tables.
 *
 * Shipping our own library was the alternative. It would have to be written out
 * beside the compiled program, signed and loaded at every start. Staying within
 * 3.39 costs nothing we need.
 */
export type Value = string | number | null;

/** Set before the first database opens, to run the tests on another SQLite library (macOS only). */
if (process.env.QUILL_TEST_SQLITE && process.platform === "darwin" && Bun.isMainThread) Database.setCustomSQLite(process.env.QUILL_TEST_SQLITE);

export type Mode = "read" | "write" | "create" | "immutable";

/**
 * Connections not closed yet. When a program ends, Bun moves the -wal file's contents
 * into any database left open, by its own means instead of checkpointIfLarge's, which
 * SQLite before 3.51.3 can't always survive. Closing them first avoids that.
 */
const unclosed = new Set<Db>();
process.on("exit", () => {
  for (const db of unclosed) db.close();
});

export class Db {
  readonly #db: Database;

  /** `immutable` reads a file that can't change, without needing to write lock files beside it. */
  constructor(path: string, mode: Mode) {
    // SQLITE_OPEN_ flags: READONLY 1, READWRITE 2, CREATE 4, URI 64.
    const flags = { read: 1, write: 2, create: 6, immutable: 1 | 64 }[mode];
    this.#db = new Database(mode === "immutable" ? `${pathToUri(path)}?immutable=1` : path, flags);
    unclosed.add(this);
  }

  exec(sql: string): void {
    this.#db.run(sql);
  }

  get<Row>(sql: string, ...values: Value[]): Row | undefined {
    return (this.#statement<Row>(sql).get(...values) as Row | null) ?? undefined;
  }

  all<Row>(sql: string, ...values: Value[]): Row[] {
    return this.#statement<Row>(sql).all(...values) as Row[];
  }

  /** One row at a time, so a query over every body only holds one of them. */
  *each<Row>(sql: string, ...values: Value[]): Generator<Row> {
    // Not cached: another query may run the same SQL while this one is half way.
    const statement = this.#db.prepare(sql) as Statement<Row, SQLQueryBindings[]>;
    try {
      yield* statement.iterate(...values);
    } finally {
      statement.finalize();
    }
  }

  /** Runs a statement and returns how many rows it changed. */
  run(sql: string, ...values: Value[]): number {
    return this.#statement(sql).run(...values).changes;
  }

  close(): void {
    unclosed.delete(this);
    this.#db.close();
  }

  /** Prepared once per connection. */
  #statement<Row>(sql: string): Statement<Row, SQLQueryBindings[]> {
    return this.#db.query(sql) as Statement<Row, SQLQueryBindings[]>;
  }
}

const pathToUri = (path: string) => `file:${encodeURI(path).replaceAll("?", "%3f").replaceAll("#", "%23")}`;

/** What went wrong, without driver-specific codes. Undefined when the error isn't from SQLite. */
export type Failure = "damaged" | "full" | "busy" | "not-writable" | "io" | "other";

export function failureOf(error: unknown): Failure | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code !== "string" || !code.startsWith("SQLITE_")) return undefined;
  if (code.startsWith("SQLITE_CORRUPT") || code === "SQLITE_NOTADB") return "damaged";
  if (code === "SQLITE_FULL") return "full";
  if (code.startsWith("SQLITE_BUSY")) return "busy";
  if (/^SQLITE_(READONLY|CANTOPEN|PERM)/.test(code)) return "not-writable";
  if (code.startsWith("SQLITE_IOERR")) return "io";
  return "other";
}
