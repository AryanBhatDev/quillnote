import { openNotes } from "../../src/store/notes.js";

/** Another program editing the note `id` in `dir`. */
const [dir = "", id = ""] = process.argv.slice(2);
const notes = openNotes(dir);
const { title, tags, revision } = notes.get(id)!;
notes.update(id, revision, { title, tags, body: "theirs" });
notes.close();
