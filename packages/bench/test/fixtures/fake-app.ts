// A stand-in for Quillnote with known delays, so the benchmark's numbers can be checked against something.
// It waits START_DELAY before its first frame and KEY_DELAY before answering each key.
import { readFileSync } from "node:fs";

const { NOTE_DIR, START_DELAY = "0", KEY_DELAY = "0", STUCK } = process.env;
const { notes } = JSON.parse(readFileSync(`${NOTE_DIR}/notes.json`, "utf8")) as { notes: { title: string; body: string }[] };
let selected = 0;
let query: string | undefined;
let text: string | undefined;

function draw() {
  const listed = query ? notes.filter((n) => n.title.includes(query!) || n.body.includes(query!)) : notes;
  const note = listed[selected];
  const rows = [...listed.slice(selected, selected + 5).map((n) => n.title), "", ...(note?.body.slice(0, 200).split("\n") ?? [])];
  if (query !== undefined) rows.push(`/ ${query}`);
  if (text !== undefined) rows.push("EDITING", ...text.split("\n"));
  process.stdout.write(`\x1b[2J\x1b[H${rows.join("\r\n")}`);
}

function key(k: string) {
  if (k === "\x1b") {
    if (query !== undefined) selected = 0;
    query = text = undefined;
  } else if (text !== undefined) text += k === "\r" ? "\n" : k;
  else if (query !== undefined) query += k;
  else if (k === "j") selected++;
  else if (k === "k") selected--;
  else if (k === "G") selected = notes.length - 1;
  else if (k === "g") selected = 0;
  else if (k === "/") query = "";
  else if (k === "\r") text = "";
  else if (k === "q") process.exit(0);
}

process.stdin.setRawMode(true);
await Bun.sleep(Number(START_DELAY));
draw();
process.stdin.on("data", async (data) => {
  if (STUCK) return;
  key(data.toString());
  await Bun.sleep(Number(KEY_DELAY));
  draw();
});
