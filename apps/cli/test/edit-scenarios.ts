import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import { note, type Scenario, stored } from "./scenarios.js";

const script = fileURLToPath(new URL("./fixtures/fake-editor.mjs", import.meta.url));

/** An editor command that runs the fake editor (test/fixtures/fake-editor.mjs) in `mode`. */
export const fakeEditor = (mode: "write" | "keep" | "fail") => `"${process.execPath}" "${script}" ${mode}`;

const groceries = note({
  id: "k3f9a2",
  title: "Groceries",
  body: "- milk\n- eggs",
  tags: ["home", "errands"],
  createdAt: "2026-01-02T08:00:00.000Z",
  updatedAt: "2026-01-03T10:30:00.000Z",
});

/** `quill edit` rows of the scenario table; they run once per storage format. */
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
];
