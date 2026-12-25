/** Deletes and restores the same notes over and over, until it's killed. */
import { openNotes } from "../../src/store/notes.js";

const [dir, count] = process.argv.slice(2) as [string, string];
const notes = openNotes(dir);
const ids = Array.from({ length: Number(count) }, (_, i) => `n${String(i).padStart(5, "0")}`);
notes.trash(ids.slice(0, 1));
console.log("ready");
for (;;) {
  const some = ids.filter(() => Math.random() < 0.3);
  if (Math.random() < 0.5) notes.trash(some);
  else notes.restore(some);
  notes.cleanTrash(5);
  // Nothing in quill writes without a gap, and the other program could wait for one until it gives up.
  Bun.sleepSync(3);
}
