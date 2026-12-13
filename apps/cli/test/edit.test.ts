import { chmod, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { jsonStore } from "../src/store/json.js";
import { fakeEditor } from "./edit-scenarios.js";
import { quill, tempDir } from "./helpers.js";
import { note } from "./scenarios.js";

const groceries = note({ id: "k3f9a2", title: "Groceries", body: "- milk\n- eggs", tags: ["home", "errands"] });

/** A notes folder holding `groceries`, a private TMPDIR, and a file the fake editor copies what it saw into. */
async function setup() {
  const notes = await tempDir();
  const tmp = await tempDir();
  const seen = join(await tempDir(), "seen.md");
  await jsonStore(notes).import([groceries]);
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
    ["malformed", fakeEditor("write"), 1],
  ] as const)("is removed when the edit is %s", async (outcome, editor, code) => {
    const { env, tmp } = await setup();
    const text = outcome === "saved" ? "---\ntitle: New\ntags:\n---\n" : "no front-matter";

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
