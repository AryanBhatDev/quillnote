import { note, type Scenario } from "./scenarios.js";

const groceries = note({
  id: "k3f9a2",
  title: "Groceries",
  body: "- milk\n- eggs",
  tags: ["home", "errands"],
  createdAt: "2026-01-02T08:00:00.000Z",
  updatedAt: "2026-01-03T10:30:00.000Z",
});

/**
 * The command scenario table. Every row runs once per storage format
 * (commands.test.ts), so rows only use quill itself to set up and check state.
 */
export const commandScenarios: Scenario[] = [
  {
    name: "show prints the title, metadata, then the body",
    notes: [groceries],
    argv: ["show", "k3f9a2"],
    code: 0,
    stdout: [
      "  Groceries",
      "  k3f9a2 · home, errands · edited 2026-01-03 10:30",
      "",
      "  - milk",
      "  - eggs",
      "",
    ].join("\n"),
  },
];
