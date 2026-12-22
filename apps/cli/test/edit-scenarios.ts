import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import type { Note } from "../src/note.js";
import { note, type Scenario, stored } from "./scenarios.js";

const script = fileURLToPath(new URL("./fixtures/fake-editor.mjs", import.meta.url));

/** An editor command that runs the fake editor (test/fixtures/fake-editor.mjs) in `mode`. */
export const fakeEditor = (mode: "write" | "keep" | "fail") => `"${process.execPath}" "${script}" ${mode}`;

const untouched = (...notes: Note[]): NonNullable<Scenario["then"]> => async (_, run) => expect(await stored(run)).toEqual(notes);

const groceries = note({
  id: "k3f9a2",
  title: "Groceries",
  body: "- milk\n- eggs",
  tags: ["home", "errands"],
  createdAt: "2026-01-02T08:00:00.000Z",
  updatedAt: "2026-01-03T10:30:00.000Z",
});

/** `quill edit` rows of the scenario table. */
export const editScenarios: Scenario[] = [
  {
    name: "edit saves what the editor wrote: title and tags from the front-matter, the rest as the body",
    notes: [groceries],
    argv: ["edit", "k3f"],
    env: {
      EDITOR: fakeEditor("write"),
      FAKE_EDITOR_TEXT: "---\ntitle: Groceries for Sunday\ntags: Home, weekend\n---\n\n- milk\n- eggs\n- bread\n",
    },
    code: 0,
    stdout: "  ✓ Saved k3f9a2  Groceries for Sunday\n",
    then: async (_, run) => {
      const [saved] = await stored(run);
      expect(saved).toMatchObject({
        id: "k3f9a2",
        title: "Groceries for Sunday",
        body: "- milk\n- eggs\n- bread",
        tags: ["home", "weekend"],
        createdAt: groceries.createdAt,
      });
      expect(Date.parse(saved?.updatedAt ?? "")).toBeGreaterThan(Date.parse(groceries.updatedAt));
    },
  },
  {
    name: "edit with an editor that changes nothing saves nothing and leaves updatedAt alone",
    notes: [groceries],
    argv: ["edit", "k3f9a2"],
    env: { EDITOR: fakeEditor("keep") },
    code: 0,
    stdout: "  No changes to k3f9a2; nothing saved.\n",
    stderr: "",
    then: untouched(groceries),
  },
  {
    name: "edit ignores changes that don't change the note (extra blank lines, tag case and spacing)",
    notes: [groceries],
    argv: ["edit", "k3f9a2"],
    env: {
      EDITOR: fakeEditor("write"),
      FAKE_EDITOR_TEXT: "---\r\ntitle:   Groceries\r\ntags: HOME,errands , home\r\n---\r\n\r\n\r\n- milk\r\n- eggs\r\n\r\n\r\n",
    },
    code: 0,
    stdout: "  No changes to k3f9a2; nothing saved.\n",
    then: untouched(groceries),
  },
  {
    name: "edit when the editor exits non-zero is a two-line error and the note is untouched",
    notes: [groceries],
    argv: ["edit", "k3f9a2"],
    env: { EDITOR: fakeEditor("fail") },
    code: 1,
    stdout: "",
    stderr: /^  ✗ The editor exited with code 3\.\n    Nothing was saved; the note is as it was\. Check that \$EDITOR \(.+\) opens a file and exits cleanly\.\n$/,
    then: untouched(groceries),
  },
  {
    name: "edit with the front-matter removed is a two-line error and the note is untouched",
    notes: [groceries],
    argv: ["edit", "k3f9a2"],
    env: { EDITOR: fakeEditor("write"), FAKE_EDITOR_TEXT: "Groceries\n\n- milk\n" },
    code: 1,
    stdout: "",
    stderr: /^  ✗ The note's front-matter is missing\.\n    Nothing was saved; the note is as it was\. Keep the --- lines with title: and tags: between them at the top\. Your text is in .+k3f9a2\.md\.\n$/,
    then: untouched(groceries),
  },
  {
    name: "edit with an unknown front-matter line is a two-line error",
    notes: [groceries],
    argv: ["edit", "k3f9a2"],
    env: { EDITOR: fakeEditor("write"), FAKE_EDITOR_TEXT: "---\ntitle: Groceries\ndue: friday\n---\nbody\n" },
    code: 1,
    stderr: /^  ✗ The front-matter line "due: friday" isn't title: or tags:\.\n    Nothing was saved; the note is as it was\. Only title: and tags: go between the --- lines\. Your text is in .+k3f9a2\.md\.\n$/,
    then: untouched(groceries),
  },
  {
    name: "edit with an empty title is a two-line error",
    notes: [groceries],
    argv: ["edit", "k3f9a2"],
    env: { EDITOR: fakeEditor("write"), FAKE_EDITOR_TEXT: "---\ntitle:\ntags: home\n---\nbody\n" },
    code: 1,
    stderr: /^  ✗ The note's title is empty\.\n    Nothing was saved; the note is as it was\. Give it a title: line between the --- lines\. Your text is in .+k3f9a2\.md\.\n$/,
    then: untouched(groceries),
  },
  {
    name: "edit enforces the title length limit and leaves the note untouched",
    notes: [groceries],
    argv: ["edit", "k3f9a2"],
    env: { EDITOR: fakeEditor("write"), FAKE_EDITOR_TEXT: `---\ntitle: ${"x".repeat(201)}\ntags:\n---\n` },
    code: 1,
    stderr: /^  ✗ The title is 201 characters long; the limit is 200\.\n/,
    then: untouched(groceries),
  },
  {
    name: "edit prefers $VISUAL over $EDITOR",
    notes: [groceries],
    argv: ["edit", "k3f9a2"],
    env: { VISUAL: fakeEditor("keep"), EDITOR: fakeEditor("fail") },
    code: 0,
    stdout: "  No changes to k3f9a2; nothing saved.\n",
  },
  {
    name: "edit keeps emoji and right-to-left text and can clear the tags and body",
    notes: [groceries],
    argv: ["edit", "k3f9a2"],
    env: { EDITOR: fakeEditor("write"), FAKE_EDITOR_TEXT: "---\ntitle: 🎉 רשימת קניות 👩‍👩‍👧\ntags:\n---\n" },
    code: 0,
    stdout: "  ✓ Saved k3f9a2  🎉 רשימת קניות 👩‍👩‍👧\n",
    then: async (_, run) =>
      expect(await stored(run)).toMatchObject([{ title: "🎉 רשימת קניות 👩‍👩‍👧", body: "", tags: [] }]),
  },
  {
    name: "edit with no id is a usage error",
    argv: ["edit"],
    code: 2,
    stderr: "  ✗ Which note? Give its id.\n    e.g. quill edit k3f9a2. Run quill list to see ids.\n",
  },
  {
    name: "edit with an unknown id never opens the editor",
    notes: [groceries],
    argv: ["edit", "zzz"],
    env: { EDITOR: fakeEditor("fail") },
    code: 1,
    stderr: '  ✗ No note has the id "zzz".\n    Run quill list to see note ids.\n',
  },
];
