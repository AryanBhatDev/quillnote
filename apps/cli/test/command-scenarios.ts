import { expect } from "vitest";
import { editScenarios } from "./edit-scenarios.js";
import { note, type Scenario, stored } from "./scenarios.js";

const ANSI = /\u001b\[/;
const ids = (notes: { id: string }[]) => notes.map((n) => n.id);
/** The keys added after 0.2, on a note that has never been organized. They follow the old ones. */
const UNPLACED = { notebook: null, favorite: false, pinned: false, archivedAt: null };
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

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

// Worst-case data: emoji, right-to-left text, very long titles, 1,000 notes.
const party = note({ id: "e1e1e1", title: "🎉 Launch party 👩‍👩‍👧", body: "Bring 🍰 and 🇯🇵 snacks", tags: ["🎉"] });
const hebrew = note({ id: "r7r7r7", title: "רשימת קניות", body: "חלב וביצים", tags: ["בית"] });
const long = note({ id: "l0l0l0", title: `${"Very long title ".repeat(40)}end` });
const thousand = Array.from({ length: 1000 }, (_, i) =>
  note({
    id: `n${i.toString(36).padStart(5, "0")}`,
    title: `Note number ${i}`,
    body: i === 777 ? "the needle" : "hay",
    updatedAt: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(),
  }),
);

/**
 * The command scenario table (commands.test.ts). Rows only use quill itself to
 * set up and check state.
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

  {
    name: "show dims only the metadata line on a terminal",
    notes: [groceries],
    argv: ["show", "k3f9a2"],
    isTTY: true,
    code: 0,
    stdout: /^  Groceries\n  \u001b\[2mk3f9a2 · home, errands · edited 2026-01-03 10:30\u001b\[0m\n\n  - milk\n/,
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

  // --json
  {
    name: "show --json prints the note as one JSON object",
    notes: [groceries],
    argv: ["show", "k3f", "--json"],
    code: 0,
    stdout: json({
      id: "k3f9a2",
      title: "Groceries",
      body: "- milk\n- eggs",
      tags: ["home", "errands"],
      createdAt: "2026-01-02T08:00:00.000Z",
      updatedAt: "2026-01-03T10:30:00.000Z",
      ...UNPLACED,
    }),
  },
  {
    name: "list --json prints every note, newest edit first",
    notes: [ideas, groceries, plans],
    argv: ["list", "--json"],
    code: 0,
    stdout: json([plans, groceries, ideas].map((n) => ({ ...n, ...UNPLACED }))),
  },
  {
    name: "list --json prints [] when there are no notes",
    argv: ["list", "--json"],
    code: 0,
    stdout: "[]\n",
  },
  {
    name: "--json is never coloured, even on a terminal",
    notes: [groceries],
    argv: ["list", "--json"],
    isTTY: true,
    code: 0,
    then: (result) => expect(result.stdout).not.toMatch(ANSI),
  },

  // find
  {
    name: "find matches title, body and tags, case-insensitively",
    notes: [
      groceries,
      note({ id: "aaaaaa", title: "MILK run", updatedAt: "2026-01-05T00:00:00.000Z" }),
      note({ id: "bbbbbb", title: "Dairy", tags: ["milky"], updatedAt: "2026-01-06T00:00:00.000Z" }),
      ideas,
    ],
    argv: ["find", "Milk", "--json"],
    code: 0,
    then: (result) =>
      expect(JSON.parse(result.stdout).map((n: { id: string }) => n.id)).toEqual(["bbbbbb", "aaaaaa", "k3f9a2"]),
  },
  {
    name: "find is an exact substring match, not a fuzzy one",
    notes: [groceries],
    argv: ["find", "grcries", "--json"],
    code: 0,
    stdout: "[]\n",
  },
  {
    name: "find prints matches as list rows",
    notes: [groceries, ideas],
    argv: ["find", "eggs"],
    code: 0,
    stdout: "  k3f9a2  Groceries  2026-01-03 10:30\n",
  },
  {
    name: "find joins several words into one search",
    notes: [plans, ideas],
    argv: ["find", "weekend", "plans"],
    code: 0,
    stdout: /^  k3a001  Weekend plans/,
  },
  {
    name: "find with no matches says so and how to widen the search",
    notes: [groceries],
    argv: ["find", "zebra"],
    code: 0,
    stdout: '  No notes contain "zebra".\n  Search is exact: try fewer letters, or run quill list.\n',
  },
  {
    name: "find with no text is a usage error",
    argv: ["find"],
    code: 2,
    stderr: '  ✗ What should quill look for?\n    Give some text, e.g. quill find milk\n',
  },

  // rm
  {
    name: "rm --yes deletes the note without asking",
    notes: [groceries, ideas],
    argv: ["rm", "k3f9a2", "--yes"],
    code: 0,
    stdout: "  ✓ Deleted k3f9a2  Groceries\n  It's in Trash for 30 days. Run quill trash restore k3f9a2 to bring it back.\n",
    then: async (_, run) => expect(ids(await stored(run))).toEqual(["p7q2m1"]),
  },
  {
    name: "rm -y works by id prefix",
    notes: [groceries, ideas],
    argv: ["rm", "p7", "-y"],
    code: 0,
    stdout: "  ✓ Deleted p7q2m1  Ideas\n  It's in Trash for 30 days. Run quill trash restore p7q2m1 to bring it back.\n",
    then: async (_, run) => expect(ids(await stored(run))).toEqual(["k3f9a2"]),
  },
  {
    name: "rm without --yes when it can't ask is a usage error and deletes nothing",
    notes: [groceries],
    argv: ["rm", "k3f9a2"],
    code: 2,
    stdout: "",
    stderr: "  ✗ quill rm needs --yes when it can't ask first.\n    Run quill rm k3f9a2 --yes to delete it.\n",
    then: async (_, run) => expect(ids(await stored(run))).toEqual(["k3f9a2"]),
  },
  {
    name: "rm on a terminal asks first, naming the note and the consequence",
    notes: [groceries],
    argv: ["rm", "k3f"],
    isTTY: true,
    env: { NO_COLOR: "1" },
    stdin: "y\n",
    code: 0,
    // The terminal echoes the answer and its newline; quill doesn't print them itself.
    stdout: `  Delete "Groceries"? You can restore it for 30 days. (y/N)   ✓ Deleted k3f9a2  Groceries\n  It's in Trash for 30 days. Run quill trash restore k3f9a2 to bring it back.\n`,
    then: async (_, run) => expect(await stored(run)).toEqual([]),
  },
  {
    name: "rm on a terminal keeps the note unless the answer is yes",
    notes: [groceries],
    argv: ["rm", "k3f9a2"],
    isTTY: true,
    env: { NO_COLOR: "1" },
    stdin: "\n",
    code: 0,
    stdout: `  Delete "Groceries"? You can restore it for 30 days. (y/N)   Nothing deleted.\n`,
    then: async (_, run) => expect(ids(await stored(run))).toEqual(["k3f9a2"]),
  },
  {
    name: "rm with an ambiguous prefix deletes nothing",
    notes: [groceries, plans],
    argv: ["rm", "k3", "--yes"],
    code: 1,
    stderr: /^  ✗ "k3" matches 2 notes\./,
    then: async (_, run) => expect(await stored(run)).toHaveLength(2),
  },
  {
    name: "rm with an unknown id is a two-line error",
    notes: [groceries],
    argv: ["rm", "zzz", "--yes"],
    code: 1,
    stderr: '  ✗ No note has the id "zzz".\n    Run quill list to see note ids.\n',
  },

  // new
  {
    name: "new --tags normalises tags: trimmed, lowercased, deduped, no empties",
    argv: ["new", "Call mum", "--tags", " Work ,urgent,WORK,, "],
    code: 0,
    stdout: /^  ✓ Saved [0-9a-z]{6}  Call mum\n$/,
    then: async (_, run) => expect((await stored(run))[0]?.tags).toEqual(["work", "urgent"]),
  },
  {
    name: "new -t can be repeated",
    argv: ["new", "Call mum", "-t", "family", "-t", "phone,Family"],
    code: 0,
    then: async (_, run) => expect((await stored(run))[0]?.tags).toEqual(["family", "phone"]),
  },
  {
    name: "new reads the body from stdin when it's piped",
    argv: ["new", "Build log"],
    stdin: "step 1 ok\nstep 2 failed\n",
    code: 0,
    then: async (_, run) =>
      expect(await stored(run)).toEqual([
        expect.objectContaining({ title: "Build log", body: "step 1 ok\nstep 2 failed" }),
      ]),
  },
  {
    name: "new with only stdin uses its first line as the title",
    argv: ["new", "-t", "logs"],
    stdin: "Deploy output\n\nall green\n",
    code: 0,
    stdout: /Saved [0-9a-z]{6}  Deploy output\n$/,
    then: async (_, run) =>
      expect(await stored(run)).toEqual([
        expect.objectContaining({ title: "Deploy output", body: "all green", tags: ["logs"] }),
      ]),
  },
  {
    name: "new accepts a title at the length limit (200 characters)",
    argv: ["new", "é".repeat(200)],
    code: 0,
  },
  {
    name: "new refuses a title over the length limit",
    argv: ["new", "x".repeat(201)],
    code: 1,
    stderr: "  ✗ The title is 201 characters long; the limit is 200.\n    Shorten the first line. Longer text can go in the body.\n",
    then: async (_, run) => expect(await stored(run)).toEqual([]),
  },
  {
    name: "new refuses a tag over the length limit (32 characters)",
    argv: ["new", "Call mum", "-t", `ok,${"t".repeat(33)}`],
    code: 1,
    stderr: `  ✗ The tag "${"t".repeat(19)}…" is 33 characters long; the limit is 32.\n    Use a shorter tag.\n`,
  },

  // list --tag
  {
    name: "list --tag shows only notes with that tag, matched like a normalised tag",
    notes: [groceries, plans, note({ id: "cccccc", title: "Milk again", tags: ["home"] })],
    argv: ["list", "--tag", " HOME ", "--json"],
    code: 0,
    then: (result) => expect(ids(JSON.parse(result.stdout))).toEqual(["k3f9a2", "cccccc"]),
  },
  {
    name: "list --tag matches whole tags, not parts of them",
    notes: [groceries],
    argv: ["list", "--tag", "err"],
    code: 0,
    stdout: '  No notes tagged "err".\n  Run quill list to see every note.\n',
  },

  // Worst-case data
  {
    name: "show prints emoji and right-to-left text as they are",
    notes: [party, hebrew],
    argv: ["show", "r7"],
    code: 0,
    stdout: "  רשימת קניות\n  r7r7r7 · בית · edited 2026-01-01 09:00\n\n  חלב וביצים\n",
  },
  {
    name: "new keeps emoji and right-to-left text intact",
    argv: ["new", "🎉 מסיבה 👩‍👩‍👧", "-t", "🎉,בית"],
    code: 0,
    then: async (_, run) =>
      expect(await stored(run)).toEqual([expect.objectContaining({ title: "🎉 מסיבה 👩‍👩‍👧", tags: ["🎉", "בית"] })]),
  },
  {
    name: "find matches emoji and right-to-left text",
    notes: [party, hebrew, groceries],
    argv: ["find", "🍰", "--json"],
    code: 0,
    then: (result) => expect(ids(JSON.parse(result.stdout))).toEqual(["e1e1e1"]),
  },
  {
    name: "list cuts a very long title at the column edge",
    notes: [long],
    argv: ["list"],
    code: 0,
    stdout: `  l0l0l0  ${"Very long title ".repeat(4).slice(0, 49)}…  2026-01-01 09:00\n`,
  },
  {
    name: "show prints a very long title in full",
    notes: [long],
    argv: ["show", "l0"],
    code: 0,
    stdout: new RegExp(`^  ${long.title}\n`),
  },
  {
    name: "rm's question cuts a very long title",
    notes: [long],
    argv: ["rm", "l0"],
    isTTY: true,
    env: { NO_COLOR: "1" },
    stdin: "n\n",
    code: 0,
    stdout: `  Delete "${"Very long title ".repeat(4).slice(0, 49)}…"? You can restore it for 30 days. (y/N)   Nothing deleted.\n`,
  },
  {
    name: "list prints all of 1,000 notes, newest first",
    notes: thousand,
    argv: ["list"],
    code: 0,
    then: (result) => {
      const lines = result.stdout.split("\n").filter(Boolean);
      expect(lines).toHaveLength(1000);
      expect(lines[0]).toMatch(/^  n000rr  Note number 999  /);
      expect(lines[999]).toMatch(/^  n00000  Note number 0    /);
    },
  },
  {
    name: "find picks one note out of 1,000",
    notes: thousand,
    argv: ["find", "needle"],
    code: 0,
    stdout: /^  n000ll  Note number 777  2026-01-01 12:57\n$/,
  },
  {
    name: "an ambiguous prefix among 1,000 notes lists the first 10 matches and counts the rest",
    notes: thousand,
    argv: ["show", "n000r"],
    code: 1,
    then: (result) => {
      const lines = result.stderr.split("\n").filter(Boolean);
      expect(lines[0]).toBe('  ✗ "n000r" matches 28 notes.');
      expect(lines.slice(2, 12)).toHaveLength(10);
      expect(lines.slice(12)).toEqual(["    and 18 more"]);
    },
  },

  ...editScenarios,
];
