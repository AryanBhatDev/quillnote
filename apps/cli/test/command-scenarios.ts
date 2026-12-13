import { note, type Scenario } from "./scenarios.js";

const groceries = note({
  id: "k3f9a2",
  title: "Groceries",
  body: "- milk\n- eggs",
  tags: ["home", "errands"],
  createdAt: "2026-01-02T08:00:00.000Z",
  updatedAt: "2026-01-03T10:30:00.000Z",
});

const plans = note({ id: "k3a001", title: "Weekend plans", updatedAt: "2026-01-04T12:00:00.000Z" });
const ideas = note({ id: "p7q2m1", title: "Ideas", updatedAt: "2026-01-01T12:00:00.000Z" });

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

  // Ids and prefixes
  {
    name: "show resolves an unambiguous id prefix",
    notes: [groceries, plans, ideas],
    argv: ["show", "p7"],
    code: 0,
    stdout: /^  Ideas\n/,
  },
  {
    name: "show treats the id case-insensitively",
    notes: [groceries, ideas],
    argv: ["show", "P7Q2M1"],
    code: 0,
    stdout: /^  Ideas\n/,
  },
  {
    name: "an ambiguous prefix lists the matching notes and exits 1",
    notes: [groceries, plans, ideas],
    argv: ["show", "k3"],
    code: 1,
    stdout: "",
    stderr: [
      '  ✗ "k3" matches 2 notes.',
      "    Type more of the id to pick one:",
      "    k3a001  Weekend plans",
      "    k3f9a2  Groceries",
      "",
    ].join("\n"),
  },
  {
    name: "an unknown id is a two-line error and exits 1",
    notes: [groceries],
    argv: ["show", "zzzzzz"],
    code: 1,
    stdout: "",
    stderr: '  ✗ No note has the id "zzzzzz".\n    Run quill list to see note ids.\n',
  },
  {
    name: "show with no id is a usage error",
    argv: ["show"],
    code: 2,
    stderr: "  ✗ Which note? Give its id.\n    e.g. quill show k3f9a2. Run quill list to see ids.\n",
  },
];
