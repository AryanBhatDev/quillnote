import { openNotes } from "../../src/store/notes.js";

/** A program that ends without closing the notes, as quill does when `head` stops reading its output. */
openNotes(process.argv[2] ?? "").list();
process.exit(0);
