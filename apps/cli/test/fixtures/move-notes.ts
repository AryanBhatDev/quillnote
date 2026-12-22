import { moveNotes } from "../../src/store/move.js";

/** Moves the 0.2 notes in `dir`, for tests that kill it or run several at once. Prints how many files it moved. */
const [dir = ""] = process.argv.slice(2);
await Bun.write(Bun.stdout, "starting\n");
const { files } = moveNotes(dir);
await Bun.write(Bun.stdout, `moved ${files.length}\n`);
