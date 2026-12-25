import { openNotes } from "../../src/store/notes.js";

/** Another program deleting the note `id` in `dir`. */
const [dir = "", id = ""] = process.argv.slice(2);
const notes = openNotes(dir);
notes.trash([id]);
notes.close();
