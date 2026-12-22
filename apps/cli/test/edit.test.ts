import { chmod, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fakeEditor } from "./edit-scenarios.js";
import { quill, seed, tempDir } from "./helpers.js";
import type { Note } from "../src/note.js";
import { openNotes } from "../src/store/notes.js";
import { note } from "./scenarios.js";
import { terminal } from "./terminal.js";

const groceries = note({ id: "k3f9a2", title: "Groceries", body: "- milk\n- eggs", tags: ["home", "errands"] });

/** A notes folder holding `groceries`, a private TMPDIR, and a file the fake editor copies what it saw into. */
async function setup() {
  const notes = await tempDir();
  const tmp = await tempDir();
  const seen = join(await tempDir(), "seen.md");
  seed(notes, [groceries]);
  return { notes, tmp, seen, env: { NOTE_DIR: notes, TMPDIR: tmp, FAKE_EDITOR_SEEN: seen } };
}

describe("quill edit's temp file", () => {
  it("is Markdown named after the note, with title and tags in front-matter above the body", async () => {
    const { env, seen } = await setup();

    await quill(["edit", "k3f9a2"], { env: { ...env, EDITOR: fakeEditor("keep") } });

    expect(await readFile(seen, "utf8")).toBe("---\ntitle: Groceries\ntags: home, errands\n---\n\n- milk\n- eggs\n");
    expect(await readFile(`${seen}.path`, "utf8")).toMatch(/k3f9a2\.md$/);
  });

  it.each([
    ["saved", fakeEditor("write"), 0],
    ["unchanged", fakeEditor("keep"), 0],
    ["editor failed", fakeEditor("fail"), 1],
  ] as const)("is removed when the edit is %s", async (_, editor, code) => {
    const { env, tmp } = await setup();
    const text = "---\ntitle: New\ntags:\n---\n";

    const result = await quill(["edit", "k3f9a2"], { env: { ...env, EDITOR: editor, FAKE_EDITOR_TEXT: text } });

    expect(result.code, result.stderr).toBe(code);
    expect(await readdir(tmp)).toEqual([]);
  });
});

describe("quill edit's editor", () => {
  it("falls back to vi when neither $VISUAL nor $EDITOR is set", async () => {
    const { env, seen } = await setup();
    const bin = await tempDir();
    await writeFile(join(bin, "vi"), `#!/bin/sh\nexec ${fakeEditor("keep")} "$@"\n`);
    await chmod(join(bin, "vi"), 0o755);

    const result = await quill(["edit", "k3f9a2"], { env: { ...env, PATH: bin } });

    expect(result.stdout).toBe("  No changes to k3f9a2; nothing saved.\n");
    expect(await readFile(seen, "utf8")).toMatch(/^---\ntitle: Groceries\n/);
  });

  it("that can't be found is a two-line error saying how to set one", async () => {
    const { env } = await setup();

    const result = await quill(["edit", "k3f9a2"], { env: { ...env, EDITOR: "no-such-editor-xyz", PATH: "/nonexistent" } });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "  ✗ Couldn't start $EDITOR (no-such-editor-xyz).\n" +
        "    Nothing was saved; the note is as it was. Set EDITOR to an editor on your PATH, e.g. export EDITOR=nano.\n",
    );
  });
});

describe("a note that another program changes while it's open in the editor", () => {
  /** An editor that saves, after another program has changed the note. */
  const racing = (dir: string) =>
    `"${process.execPath}" "${join(import.meta.dirname, "fixtures", "change-note.ts")}" "${dir}" k3f9a2 && ${fakeEditor("write")}`;
  const mine = "---\ntitle: Groceries\ntags: home\n---\n\nmine\n";
  const bodies = async (dir: string) => {
    const notes: Note[] = JSON.parse((await quill(["list", "--json"], { env: { NOTE_DIR: dir } })).stdout);
    return Object.fromEntries(notes.map((n) => [n.id === "k3f9a2" ? "k3f9a2" : "new", n.body]));
  };

  it("keeps both texts, and quill edit says where yours is", async () => {
    const { env, notes } = await setup();

    const result = await quill(["edit", "k3f"], { env: { ...env, EDITOR: racing(notes), FAKE_EDITOR_TEXT: mine } });

    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toMatch(
      /^  ✓ Saved (\w{6})  Groceries\n  k3f9a2 changed while you were editing\. It was left as it is, and your text is in \1\.\n$/,
    );
    expect(await bodies(notes)).toEqual({ k3f9a2: "theirs", new: "mine" });
  });

  it("keeps both texts from the notes view too", async () => {
    const { env, notes } = await setup();
    const t = await terminal([], { env: { ...env, EDITOR: racing(notes), FAKE_EDITOR_TEXT: mine } });
    await t.waitFor("› Groceries");
    await t.press("e");

    await t.waitFor("k3f9a2 changed while you were editing");
    expect(t.screen()).toContain("mine");
    await t.press("q");
    await t.result;
    expect(await bodies(notes)).toEqual({ k3f9a2: "theirs", new: "mine" });
  });

  it("keeps your text in a new note when the note was deleted", async () => {
    const { env, notes, tmp } = await setup();
    const editor = `"${process.execPath}" "${join(import.meta.dirname, "fixtures", "delete-note.ts")}" "${notes}" k3f9a2 && ${fakeEditor("write")}`;

    const result = await quill(["edit", "k3f"], { env: { ...env, EDITOR: editor, FAKE_EDITOR_TEXT: mine } });

    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toMatch(
      /^  ✓ Saved (\w{6})  Groceries\n  k3f9a2 was deleted while you were editing\. Your text is in a new note, \1\.\n$/,
    );
    expect(await bodies(notes)).toEqual({ new: "mine" });
    expect(await readdir(tmp)).toEqual([]);
  });

  it("opens in the notes view with the text it has now, not the text it had when it was selected", async () => {
    const { env, notes, seen } = await setup();
    const t = await terminal([], { env: { ...env, EDITOR: fakeEditor("write"), FAKE_EDITOR_TEXT: mine } });
    await t.waitFor("› Groceries");
    const other = openNotes(notes);
    const { title, tags, revision } = other.get("k3f9a2")!;
    other.update("k3f9a2", revision, { title, tags, body: "theirs" });
    other.close();

    await t.press("e");
    await t.waitFor("✓ Saved k3f9a2");
    expect(await readFile(seen, "utf8")).toContain("theirs");
    await t.press("q");
    await t.result;
    expect(await bodies(notes)).toEqual({ k3f9a2: "mine" });
  });
});

describe("text that can't be saved after the editor closes", () => {
  /** The file the last line of an error says the text is in. */
  const kept = async (stderr: string) => {
    const path = /Your text is in (.+)\.\n$/.exec(stderr)?.[1];
    expect(path, stderr).toBeDefined();
    return readFile(path!, "utf8");
  };

  it.each([
    ["the front-matter is gone", "Groceries\n\n- milk\n- a long afternoon's work\n"],
    ["the title is too long", `---\ntitle: ${"x".repeat(201)}\ntags:\n---\n\na long afternoon's work\n`],
  ])("stays in its file, and the error says where, when %s", async (_, text) => {
    const { env, tmp } = await setup();
    const result = await quill(["edit", "k3f9a2"], { env: { ...env, EDITOR: fakeEditor("write"), FAKE_EDITOR_TEXT: text } });

    expect(result.code).toBe(1);
    expect(result.stderr.split("\n")).toHaveLength(3);
    expect(await kept(result.stderr)).toBe(text);
    expect(await readdir(tmp)).toHaveLength(1);
  });

  it("stays in its file when the notes can't be written any more", async () => {
    const { env, notes } = await setup();
    const text = "---\ntitle: Groceries\ntags:\n---\n\na long afternoon's work\n";
    const editor = `"${process.execPath}" "${join(import.meta.dirname, "fixtures", "upgrade-tables.ts")}" "${notes}" && ${fakeEditor("write")}`;
    const result = await quill(["edit", "k3f9a2"], { env: { ...env, EDITOR: editor, FAKE_EDITOR_TEXT: text } });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("was written by a newer version of quill");
    expect(await kept(result.stderr)).toBe(text);
  });
});
