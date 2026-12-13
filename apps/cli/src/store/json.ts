import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isPermissionError } from "../config.js";
import { QuillError } from "../errors.js";
import { createNote, type NewNote, type Note, type NoteChanges, updateNote } from "../note.js";
import type { Store } from "./store.js";

export const JSON_FILE = "notes.json";
const VERSION = 1;

interface JsonFile {
  version: number;
  notes: Note[];
}

/** One `notes.json` in `dir`, rewritten atomically (temp file + rename) on every change. */
export function jsonStore(dir: string, now: () => Date = () => new Date()): Store {
  const path = join(dir, JSON_FILE);

  async function read(): Promise<JsonFile> {
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: VERSION, notes: [] };
      throw error;
    }
    try {
      return JSON.parse(text) as JsonFile;
    } catch {
      throw new QuillError(
        `${path} isn't valid JSON.`,
        "Fix the file by hand or restore it from a backup, then run the command again.",
      );
    }
  }

  async function write(file: JsonFile): Promise<void> {
    const temp = `${path}.${randomBytes(4).toString("hex")}.tmp`;
    try {
      await mkdir(dir, { recursive: true });
      await writeFile(temp, `${JSON.stringify(file, null, 2)}\n`, "utf8");
      await rename(temp, path);
    } catch (error) {
      await rm(temp, { force: true });
      if (isPermissionError(error)) {
        throw new QuillError(
          `Can't write to ${dir}.`,
          "Pick a folder you can write to with quill config --dir <folder>, or fix its permissions.",
        );
      }
      throw error;
    }
  }

  return {
    async list() {
      const { notes } = await read();
      return [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    async create(input: NewNote) {
      const file = await read();
      const note = createNote(input, new Set(file.notes.map((n) => n.id)), now());
      await write({ version: VERSION, notes: [...file.notes, note] });
      return note;
    },

    async update(id: string, changes: NoteChanges) {
      const file = await read();
      const existing = file.notes.find((n) => n.id === id);
      if (!existing) return undefined;
      const saved = updateNote(existing, changes, now());
      await write({ version: VERSION, notes: file.notes.map((n) => (n.id === id ? saved : n)) });
      return saved;
    },

    async remove(id: string) {
      const file = await read();
      const notes = file.notes.filter((n) => n.id !== id);
      if (notes.length === file.notes.length) return false;
      await write({ version: VERSION, notes });
      return true;
    },

    async import(notes: readonly Note[]) {
      const file = await read();
      await write({ version: VERSION, notes: [...file.notes, ...notes] });
    },
  };
}
