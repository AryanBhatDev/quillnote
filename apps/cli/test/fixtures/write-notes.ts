import { openNotes } from "../../src/store/notes.js";

/** Writes notes one at a time until it has made `count` or is killed, printing each one's id once it's saved. */
const [dir = "", name = "", count = "Infinity"] = process.argv.slice(2);
const notes = openNotes(dir);
for (let i = 0; i < Number(count); i++) {
  const { id } = notes.create({ title: `${name} ${i}`, body: "text ".repeat(5_000), tags: [name] });
  await Bun.write(Bun.stdout, `${id}\n`);
}
notes.close();
