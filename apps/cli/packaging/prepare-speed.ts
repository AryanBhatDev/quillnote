import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Note } from "../src/note.js";
import { openNotes } from "../src/store/notes.js";

/** Turns the benchmark's generated notes.json, in its temporary home, into the database this version reads. */
const [dir = ""] = process.argv.slice(2);
const file = join(dir, "notes.json");
const { notes } = JSON.parse(await readFile(file, "utf8")) as { notes: Note[] };
await rm(file);
const store = openNotes(dir);
store.import(notes);
store.close();
