import { execFile, spawn } from "node:child_process";
import { chmod, copyFile, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { openDatabase } from "../src/store/open.js";
import { openNotes } from "../src/store/notes.js";
import { fakeEditor } from "./edit-scenarios.js";
import { quill, seed, tempDir, with02Keys } from "./helpers.js";
import { note } from "./scenarios.js";

const fixture = (name: string) => join(import.meta.dirname, "fixtures", name);
const listed = async (dir: string): Promise<Note[]> => {
  const result = await quill(["list", "--json"], { env: { NOTE_DIR: dir } });
  expect(result.stderr).toBe("");
  return with02Keys(JSON.parse(result.stdout));
};

describe("an upgrade that's killed", () => {
  // The copy is written under a temporary name, then renamed, then the tables change.
  it.each([
    ["while copying the database", (files: string[]) => files.some((f) => f.endsWith(".tmp"))],
    ["while changing the tables", (files: string[]) => files.includes("notes.db.v2.bak")],
  ])("%s leaves the notes as they were", async (_, reached) => {
    const dir = await tempDir();
    const notes = Array.from({ length: 300 }, (_, i) =>
      note({ id: `n${String(i).padStart(5, "0")}`, title: `Note ${i}`, body: `text ${i} `.repeat(3_000), tags: ["kept"] }),
    );
    seed(dir, notes);

    const child = spawn(process.execPath, [fixture("upgrade-notes.ts"), dir]);
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    const ended = new Promise((resolve) => child.on("close", resolve));
    while (!reached(await readdir(dir))) expect(child.exitCode, "the upgrade ended by itself").toBe(null);
    child.kill("SIGKILL");
    await ended;
    expect(out).not.toContain("done");

    const after = await listed(dir);
    expect(after).toHaveLength(300);
    expect(after.sort((a, b) => a.id.localeCompare(b.id))).toEqual(notes);
    expect((await quill(["new", "Another"], { env: { NOTE_DIR: dir } })).code).toBe(0);
  }, 60_000);
});

// A real, tiny disk. Making one needs no administrator rights on macOS only.
describe.runIf(process.platform === "darwin")("a full disk", () => {
  const run = promisify(execFile);

  async function smallDisk<T>(work: (dir: string) => Promise<T>): Promise<T> {
    const folder = await tempDir();
    const image = join(folder, "disk.dmg");
    const mount = join(folder, "disk");
    await run("hdiutil", ["create", "-size", "8m", "-fs", "HFS+", "-volname", "quill-test", image]);
    await run("hdiutil", ["attach", image, "-nobrowse", "-mountpoint", mount]);
    try {
      return await work(mount);
    } finally {
      await run("hdiutil", ["detach", mount, "-force"]);
    }
  }

  /** Uses up every last block. */
  async function fill(dir: string) {
    for (let size = 1 << 20, n = 0; size >= 512; ) {
      try {
        await writeFile(join(dir, `filler-${n++}`), Buffer.alloc(size, 1));
      } catch {
        size >>= 1;
      }
    }
  }

  it("is a two-line error, loses nothing, and works again once there's space", async () => {
    await smallDisk(async (disk) => {
      const dir = join(disk, "Notes");
      const env = { NOTE_DIR: dir };
      const kept = note({ id: "aaaaa1", title: "Kept", body: "text" });
      seed(dir, [kept]);
      await fill(disk);

      const failed = await quill(["new"], { env, stdin: `Too big\n${"some words ".repeat(30_000)}` });
      expect(failed).toEqual({
        code: 1,
        stdout: "",
        stderr: `  ✗ The disk with ${dir} is full, so nothing was saved.\n    Free some space, then try again. Your other notes are safe.\n`,
      });
      expect((await quill(["edit", "aaaaa1"], { env: { ...env, EDITOR: "sed -i '' s/text/changed/" } })).code).toBe(1);
      expect(await listed(dir)).toEqual([kept]);

      for (const name of await readdir(disk)) if (name.startsWith("filler")) await rm(join(disk, name));
      expect((await quill(["new", "Fits now"], { env })).code).toBe(0);
      expect((await listed(dir)).map((n) => n.title).sort()).toEqual(["Fits now", "Kept"]);
      const db = openDatabase(dir, false)!;
      expect(db.all("PRAGMA integrity_check")).toEqual([{ integrity_check: "ok" }]);
      db.close();
    });
  }, 60_000);

  it("filling up while the notes are open loses nothing that was saved", async () => {
    await smallDisk(async (disk) => {
      const dir = join(disk, "Notes");
      const notes = openNotes(dir);
      const saved: string[] = [];
      expect(() => {
        for (;;) saved.push(notes.create({ title: `Note ${saved.length}`, body: "some words ".repeat(20_000) }).id);
      }).toThrow(`The disk with ${dir} is full, so nothing was saved.`);
      expect(saved.length).toBeGreaterThan(3);
      expect(notes.list().map((n) => n.id).sort()).toEqual([...saved].sort());
      notes.close();
      expect((await listed(dir)).map((n) => n.id).sort()).toEqual([...saved].sort());
    });
  }, 60_000);
});

describe("a read-only folder", () => {
  const locked = async <T>(dir: string, work: () => Promise<T>): Promise<T> => {
    for (const name of await readdir(dir)) await chmod(join(dir, name), 0o400);
    await chmod(dir, 0o500);
    try {
      return await work();
    } finally {
      await chmod(dir, 0o700);
    }
  };
  const cantWrite = (dir: string) =>
    `  ✗ Can't write to ${dir}.\n    Pick a folder you can write to with quill config --dir <folder>, or fix its permissions.\n`;

  it("can be read, and every change is a two-line error", async () => {
    const dir = await tempDir();
    const env = { NOTE_DIR: dir, TMPDIR: await tempDir(), EDITOR: fakeEditor("write"), FAKE_EDITOR_TEXT: "---\ntitle: New\ntags:\n---\n" };
    const kept = note({ id: "aaaaa1", title: "Kept", body: "text" });
    seed(dir, [kept]);
    await locked(dir, async () => {
      for (const args of [["new", "Hello"], ["rm", "aaaaa1", "--yes"]]) {
        expect(await quill(args, { env }), args[0]).toEqual({ code: 1, stdout: "", stderr: cantWrite(dir) });
      }
      const edit = await quill(["edit", "aaaaa1"], { env });
      expect(edit.code).toBe(1);
      expect(edit.stderr.startsWith(cantWrite(dir).trimEnd())).toBe(true);
      const file = /Your text is in (.+)\.\n$/.exec(edit.stderr)?.[1] ?? "";
      expect(await readFile(file, "utf8")).toBe(env.FAKE_EDITOR_TEXT);
      expect(await listed(dir)).toEqual([kept]);
    });
  });

  it("isn't read when a killed program left saved notes in the -wal file, rather than leaving them out", async () => {
    const open = await tempDir();
    const dir = await tempDir();
    const app = openNotes(open);
    app.create({ title: "Only in the -wal file" });
    for (const name of ["notes.db", "notes.db-wal"]) await copyFile(join(open, name), join(dir, name));
    app.close();

    await locked(dir, async () => {
      expect(await quill(["list"], { env: { NOTE_DIR: dir } })).toEqual({ code: 1, stdout: "", stderr: cantWrite(dir) });
    });
    for (const name of await readdir(dir)) await chmod(join(dir, name), 0o600);
    expect((await listed(dir)).map((n) => n.title)).toEqual(["Only in the -wal file"]);
  });
});

describe("a damaged notes.db", () => {
  it("is named in a two-line error, and left as it is", async () => {
    const dir = await tempDir();
    const file = join(dir, "notes.db");
    const text = "just some text, long enough to have a header ".repeat(10);
    await writeFile(file, text);

    for (const args of [["list"], ["list", "--json"], ["find", "a"], ["show", "aaaaa1"], ["new", "Hello"]]) {
      expect(await quill(args, { env: { NOTE_DIR: dir } }), args.join(" ")).toEqual({
        code: 1,
        stdout: "",
        stderr: `  ✗ ${file} isn't a readable SQLite database.\n    Restore it from a backup, or move it away to start fresh.\n`,
      });
    }
    expect(await readFile(file, "utf8")).toBe(text);
  });
});

it("lists never read a note's text: they work without it", async () => {
  const dir = await tempDir();
  seed(dir, [note({ id: "aaaaa1", title: "Kept", body: "text", tags: ["home"] })]);
  const db = openDatabase(dir, false)!;
  db.exec("ALTER TABLE bodies RENAME TO gone");
  db.close();

  for (const args of [["list"], ["list", "--tag", "home"]]) {
    expect((await quill(args, { env: { NOTE_DIR: dir } })).stdout).toContain("aaaaa1  Kept");
  }
  expect((await quill(["show", "aaaaa1"], { env: { NOTE_DIR: dir } })).code).toBe(1);
});
