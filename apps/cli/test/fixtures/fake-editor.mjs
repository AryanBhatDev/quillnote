// A stand-in for $EDITOR in tests. quill runs it as `<editor command> <file>`.
//
//   fake-editor.mjs write   replaces the file with $FAKE_EDITOR_TEXT
//   fake-editor.mjs keep    leaves the file as it is
//   fake-editor.mjs fail    exits with code 3 without touching the file
//
// With $FAKE_EDITOR_SEEN set, it first copies the file it was given there and
// writes the file's path to `$FAKE_EDITOR_SEEN.path`, so tests can check what
// quill wrote and that the file is gone afterwards.
import { copyFileSync, writeFileSync } from "node:fs";

const [mode, file] = process.argv.slice(2);
if (process.env.FAKE_EDITOR_SEEN) {
  copyFileSync(file, process.env.FAKE_EDITOR_SEEN);
  writeFileSync(`${process.env.FAKE_EDITOR_SEEN}.path`, file);
}
if (mode === "write") writeFileSync(file, process.env.FAKE_EDITOR_TEXT ?? "");
if (mode === "fail") process.exit(3);
