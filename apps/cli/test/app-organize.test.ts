import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { openNotes, type Notes } from "../src/store/notes.js";
import { filterOf } from "../src/app/places.js";
import { displayWidth } from "../src/ui/format.js";
import { seed, tempDir } from "./helpers.js";
import { putInNotebooks } from "./notebooks.js";
import { KEY, terminal, type TerminalOptions } from "./terminal.js";

const note = (n: number, tags: string[] = []): Note => {
  const at = new Date(Date.UTC(2026, 0, 1) - n * 60_000).toISOString();
  return { id: `n${String(n).padStart(5, "0")}`, title: `Title ${n}`, body: `Text of ${n}`, tags, createdAt: at, updatedAt: at };
};

async function open(notes: readonly Note[], { notebooks = {}, before, ...options }: TerminalOptions & { notebooks?: Record<string, string[]>; before?: (store: Notes) => void } = {}) {
  const dir = await tempDir();
  seed(dir, notes);
  putInNotebooks(dir, notebooks);
  /** Reads or changes what's on disk, as another program would. */
  const disk = <T>(use: (store: Notes) => T): T => {
    const store = openNotes(dir);
    try {
      return use(store);
    } finally {
      store.close();
    }
  };
  if (before) disk(before);
  const t = await terminal([], { ...options, env: { NOTE_DIR: dir, ...options.env } });
  await t.waitFor("q quit");
  return { t, disk, dir };
}
type App = Awaited<ReturnType<typeof open>>["t"];
/** A pane's rows, without the selection's mark. */
const pane = (t: App, index: number) => t.screen().split("\n").slice(2, -4).map((row) => (row.split("│")[index] ?? "").slice(index === 0 ? 1 : 0).replace("›", " ").trimEnd()).filter((row) => row.trim());
const left = (t: App) => pane(t, 0).filter((row) => !/^ ?(Notebooks|Tags) ─/.test(row)).map((row) => row.slice(2).replace(/ +(?=\S+$)/, " "));
const titles = (t: App) => pane(t, 1).map((row) => /Title \d+/.exec(row)?.[0]).filter(Boolean);

describe("the left pane", () => {
  it("has the fixed places, notebooks and tags with their counts, and shows the notes in each", async () => {
    const { t } = await open([note(1, ["work/api"]), note(2, ["work", "home"]), note(3), note(4, ["work"]), note(5)], {
      notebooks: { Job: ["n00001"], "Job/Deep": ["n00002"], Fun: [] },
      before: (store) => {
        store.mark(["n00003", "n00002"], { favorite: true });
        store.mark(["n00005"], { pinned: true });
        store.mark(["n00004"], { archived: true });
      },
    });
    await t.waitFor("#work");
    expect(left(t)).toEqual(["All notes 4", "Recent 4", "Favorites 2", "Archive 1", "Trash 0", "  Fun 0", "▾ Job 2", "    Deep 1", "  #home 1", "▸ #work 2"]);
    // Pinned first, and nothing archived.
    expect(titles(t)).toEqual(["Title 5", "Title 1", "Title 2", "Title 3"]);
    await t.press(KEY.left, "j");
    expect(titles(t)).toEqual(["Title 1", "Title 2", "Title 3", "Title 5"]);
    await t.press("j");
    expect(titles(t)).toEqual(["Title 2", "Title 3"]);
    await t.press("j");
    expect(titles(t)).toEqual(["Title 4"]);
    await t.press("j");
    await t.waitFor("Trash is empty.");
    await t.press("j", "j");
    expect(titles(t)).toEqual(["Title 1", "Title 2"]);
    await t.press("G");
    expect(titles(t)).toEqual(["Title 1", "Title 2"]);
    await t.press(" ");
    expect(left(t).slice(-2)).toEqual(["▾ #work 2", "    #api 1"]);
    await t.press("j");
    expect(titles(t)).toEqual(["Title 1"]);
  });

  it("folds and unfolds with Space, and says when there's nothing to fold", async () => {
    const { t } = await open([note(1)], { notebooks: { Job: [], "Job/Deep": ["n00001"], "Job/Deep/Deeper": [], Zoo: [] } });
    await t.press(KEY.left, "j", "j", "j", "j", "j", " ");
    expect(left(t).slice(5)).toEqual(["▸ Job 1", "  Zoo 0"]);
    expect(t.screen()).toContain("space unfold");
    await t.press("j");
    expect(titles(t)).toEqual([]);
    await t.press("k", " ");
    expect(left(t).slice(5)).toEqual(["▾ Job 1", "  ▾ Deep 1", "      Deeper 0", "  Zoo 0"]);
    await t.press("g", " ");
    await t.waitFor("There's nothing inside it.");
  });
});

it("n saves into the chosen notebook, and says which one", async () => {
  const { t, disk } = await open([note(1)], { notebooks: { Job: [], "Job/Deep": [] } });
  await t.press(KEY.left, "G", "n");
  await t.waitFor("Title");
  await t.press("In the deep", KEY.enter);
  await t.press("text", KEY.enter);
  await t.waitFor("Saved in Job/Deep");
  expect(disk((store) => store.list()[0])).toMatchObject({ title: "In the deep", notebook: { path: "Job/Deep" } });
  expect(t.screen()).toMatch(/› +Deep/);
});

describe("notebooks", () => {
  it("are created, renamed, moved and deleted, and a deleted one's notes are kept", async () => {
    const { t, disk } = await open([note(1), note(2)], { notebooks: { Job: ["n00001"], Zoo: ["n00002"] } });
    const paths = () => disk((store) => store.notebooks().map(({ path, notes }) => `${path} ${notes}`));
    await t.press(KEY.left, "j", "j", "j", "j", "j", "N");
    await t.waitFor("New notebook in Job:");
    // Letters are the name's, whatever they do in the panes.
    await t.press("q", "d", " ", "n", KEY.enter);
    await t.waitFor("✓ Created Job/qd n");
    expect(paths()).toEqual(["Job 1", "Job/qd n 0", "Zoo 1"]);
    await t.press("R");
    await t.waitFor("Rename qd n to:");
    await t.press("2", KEY.enter);
    await t.waitFor("✓ Renamed qd n to qd n2");
    await t.press("M");
    await t.waitFor("Move qd n2 into:");
    await t.press("zo", KEY.enter);
    await t.waitFor("✓ Moved qd n2 into Zoo");
    expect(paths()).toEqual(["Job 1", "Zoo 1", "Zoo/qd n2 0"]);
    await t.press("k", "D");
    expect(await t.waitFor("Delete the notebook Zoo?")).toContain("1 note and 1 notebook will be kept, and move out of it.");
    // Enter alone must not delete.
    await t.press(KEY.enter, "n");
    expect(paths()).toHaveLength(3);
    await t.press("D", "y");
    await t.waitFor("✓ Deleted Zoo. 1 note and 1 notebook moved out of it");
    expect(paths()).toEqual(["Job 1", "qd n2 0"]);
    expect(titles(t)).toEqual(["Title 1", "Title 2"]);
  });

  it("a name that's taken leaves the question open with what was typed, and Esc changes nothing", async () => {
    const { t, disk } = await open([note(1)], { notebooks: { Job: [] } });
    await t.press("N");
    await t.waitFor("New notebook:");
    await t.press("Job", KEY.enter);
    expect(await t.waitFor("There is already a notebook called")).toContain("New notebook: Job");
    await t.press("s", KEY.escape);
    await t.waitFor("q quit");
    expect(disk((store) => store.notebooks())).toHaveLength(1);
  });

  it("say why when none is chosen", async () => {
    const { t } = await open([note(1)]);
    await t.press(KEY.left, "R");
    await t.waitFor("Choose a notebook in the Library first.");
    await t.press("m");
    await t.waitFor("There are no notebooks yet. Press N to make one.");
  });
});

describe("a note", () => {
  it("moves to a notebook by part of its name, and keeps everything else", async () => {
    const { t, disk } = await open([note(1), note(2)], { notebooks: { Job: [], "Job/Deep": [], Zoo: [] } });
    const before = disk((store) => store.get("n00001"))!;
    await t.press("m");
    await t.waitFor("Move Title 1 into:");
    await t.press("nothing", KEY.enter);
    await t.waitFor("No notebook has that in its name.");
    await t.press(KEY.ctrlU, "ee", KEY.enter);
    await t.waitFor("✓ Moved n00001  Title 1 into Job/Deep");
    const { notebook, ...rest } = disk((store) => store.get("n00001"))!;
    expect(notebook?.path).toBe("Job/Deep");
    expect({ ...rest, notebook: null }).toEqual(before);
    await t.press("m", KEY.down, KEY.down, KEY.enter);
    await t.waitFor("✓ Moved n00001  Title 1 out of its notebook");
  });

  it("is marked with f, p and a, and leaves the lists it's no longer in", async () => {
    const { t, disk } = await open([note(1), note(2), note(3)]);
    await t.press("j", "f");
    await t.waitFor("✓ Added to Favorites: n00002");
    await t.press("j", "p");
    await t.waitFor("✓ Pinned n00003");
    expect(titles(t)).toEqual(["Title 3", "Title 1", "Title 2"]);
    expect(t.screen()).toMatch(/› Title 3 +↑ /);
    await t.press("a");
    await t.waitFor("✓ Archived n00003");
    expect(titles(t)).toEqual(["Title 1", "Title 2"]);
    expect(left(t).slice(0, 4)).toEqual(["All notes 2", "Recent 2", "Favorites 1", "Archive 1"]);
    await t.press(KEY.left, "j", "j", "j", "a");
    await t.waitFor("✓ Took out of the archive: n00003");
    expect(pane(t, 1).join(" ")).toContain("Nothing is archived.");
    expect(disk((store) => store.get("n00003"))).toMatchObject({ pinned: true, archivedAt: null });
  });
});

describe("the tags field in the editor", () => {
  const toTags = async (t: App) => {
    await t.press("e", "\x14", "\x14");
    await t.waitFor("tags:");
  };
  const tagsOf = (disk: Awaited<ReturnType<typeof open>>["disk"], id = "n00001") => disk((store) => store.get(id)?.tags);

  it("saves tags as typed, without a # or empty parts, and leaves odd ones from 0.2 alone", async () => {
    const { t, disk } = await open([note(1, ["#urgent", "a//b"])]);
    await toTags(t);
    await t.press(KEY.end, ", #Work//API/, home,, home");
    await expect.poll(() => tagsOf(disk)).toEqual(["#urgent", "a//b", "work/api", "home"]);
    await t.press(KEY.enter, "more ");
    await expect.poll(() => disk((store) => store.get("n00001")?.body)).toBe("more Text of 1");
    await t.press(KEY.escape);
    await t.waitFor("▸ #work");
    expect(tagsOf(disk)).toHaveLength(4);
  });

  it("keeps a tag that can't be saved, says why, and puts it in the file when quitting", async () => {
    const { t, disk } = await open([note(1)]);
    await toTags(t);
    await t.press("x".repeat(33));
    await t.waitFor(/Not saved: The tag .* is 33 characters long; the limit is 32/);
    await t.press(KEY.ctrlC);
    await t.waitFor("Press ctrl+c again");
    await t.press(KEY.ctrlC);
    const { stderr } = await t.result;
    const file = /They're in (\S+\.md)/.exec(stderr)![1]!;
    expect(await readFile(file, "utf8")).toContain("x".repeat(33));
    expect(tagsOf(disk)).toEqual([]);
  });

  it("puts them in the new note when another program changed this one", async () => {
    const { t, disk } = await open([note(1, ["old"])]);
    await toTags(t);
    disk((store) => store.update("n00001", 1, { title: "Theirs", body: "theirs", tags: ["theirs"] }));
    await t.press(KEY.end, ", mine");
    await t.waitFor("Your text is in a new note");
    expect(tagsOf(disk)).toEqual(["theirs"]);
    expect(disk((store) => store.list()).find(({ title }) => title === "Title 1")?.tags).toEqual(["old", "mine"]);
  });
});

it("quill new -n asks for the note, then saves it in that notebook", async () => {
  const { disk, dir } = await open([note(1)], { notebooks: { Job: [] } });
  const t = await terminal(["new", "-n", "job"], { env: { NOTE_DIR: dir } });
  await t.waitFor("Title");
  await t.press("Asked", KEY.enter);
  await t.waitFor("Body");
  await t.press("text", KEY.enter);
  expect((await t.result).code).toBe(0);
  expect(disk((store) => store.list()[0])).toMatchObject({ title: "Asked", notebook: { path: "Job" } });
});

describe("a search", () => {
  const NOTES = [note(1, ["work/api"]), note(2, ["work"]), note(3), note(4), ...Array.from({ length: 25 }, (_, i) => note(i + 5))];
  const before = (store: Notes) => {
    store.mark(["n00003", "n00004"], { favorite: true });
    store.mark(["n00004"], { archived: true });
  };

  it("stays inside the chosen place, and from All notes finds archived notes too, marked", () => {
    const filters: [string, Parameters<Notes["search"]>[2], number[]][] = [
      ["All notes", undefined, NOTES.map((_, i) => i + 1)],
      ["Recent", filterOf({ kind: "recent" }), [1, 2, 3, ...Array.from({ length: 17 }, (_, i) => i + 5)]],
      ["Favorites", filterOf({ kind: "favorites" }), [3]],
      ["Archive", filterOf({ kind: "archive" }), [4]],
      ["#work", filterOf({ kind: "tag", tag: "work" }), [1, 2]],
    ];
    return open(NOTES, { before }).then(async ({ t, disk }) => {
      disk((store) => {
        // Each word is looked for in another way: in titles, in texts, and by near spelling.
        for (const query of ["title", "text", "tilte"]) {
          for (const [name, filter, found] of filters) {
            expect(store.search(query, 100, filter).map((hit) => Number(hit.note.id.slice(1))).sort((a, b) => a - b), `${query} in ${name}`).toEqual(found);
          }
        }
      });
      await t.press("/", "title 4", KEY.enter);
      await t.waitFor(/› Title 4 +archived/);
      await t.press(KEY.escape, "q");
    });
  });

  it("looks in the notebooks inside the chosen one", async () => {
    const { t } = await open(NOTES, { notebooks: { Job: ["n00001"], "Job/Deep": ["n00002"] } });
    await t.press(KEY.left, "j", "j", "j", "j", "j", "/", "title", KEY.enter);
    await expect.poll(() => titles(t)).toEqual(["Title 1", "Title 2"]);
  });

  it("goes on after an archived match was edited", async () => {
    const { t, disk } = await open(NOTES, { before });
    await t.press("/", "title 4", KEY.enter);
    await t.waitFor(/› Title 4 +archived/);
    await t.press("e", "New ");
    await t.waitFor("New Text of 4");
    await t.press(KEY.escape);
    await expect.poll(() => disk((store) => store.get("n00004")?.body)).toBe("New Text of 4");
    await t.waitFor(/› Title 4 +archived/);
    expect(t.screen()).toContain("/ title 4");
  });
});

describe("when another program deleted the notebook", () => {
  const JOB = [KEY.left, "j", "j", "j", "j", "j"];
  const drop = (store: Notes, name: string) => store.removeNotebook(store.notebooks().find((notebook) => notebook.name === name)!.seq);

  it.each([["R", "Rename", "ob"], ["M", "Move Job", ""], ["D", "Delete the notebook", "y"]])("%s closes its question and says so", async (key, question, answer) => {
    const { t, disk } = await open([note(1)], { notebooks: { Job: ["n00001"], Zoo: [] } });
    await t.press(...JOB, key);
    await t.waitFor(question);
    disk((store) => drop(store, "Job"));
    await t.press(...(answer ? [answer] : []), ...(key === "D" ? [] : [KEY.enter]));
    await t.waitFor(/Job.*(isn't there|deleted)|notebook.*(isn't there|deleted)/);
    expect(t.screen()).not.toContain(question);
    expect(left(t)).toEqual(["All notes 1", "Recent 1", "Favorites 0", "Archive 0", "Trash 0", "Zoo 0"]);
    expect(titles(t)).toEqual(["Title 1"]);
  });

  it("D says so when it's gone before the question", async () => {
    const { t, disk } = await open([note(1)], { notebooks: { Job: ["n00001"], Zoo: [] } });
    await t.press(...JOB);
    disk((store) => drop(store, "Job"));
    await t.press("D");
    await t.waitFor(/notebook.*(isn't there|deleted)/);
    expect(left(t)).not.toContain("Job 1");
    expect(t.screen()).not.toContain("Delete the notebook");
  });

  it("n still saves the note that was being written, outside every notebook", async () => {
    const { t, disk } = await open([note(1)], { notebooks: { Job: ["n00001"], Zoo: [] } });
    await t.press(...JOB, "n");
    await t.waitFor(/[Tt]itle/);
    disk((store) => drop(store, "Job"));
    await t.press("Precious", KEY.enter);
    await t.waitFor(/Precious[\s\S]*/);
    await t.press("words", KEY.enter);
    await t.waitFor("Saved");
    expect(disk((store) => store.list().find(({ title }) => title === "Precious"))).toMatchObject({ notebook: null });
    expect(left(t)).toEqual(["All notes 2", "Recent 2", "Favorites 0", "Archive 0", "Trash 0", "Zoo 0"]);
  });

  it("leaves it out of the choices, and the question stays open", async () => {
    const { t, disk } = await open([note(1)], { notebooks: { Job: [], Zoo: [] } });
    await t.press("m", "job");
    await t.waitFor("› Job");
    disk((store) => drop(store, "Job"));
    await t.press(KEY.enter, KEY.ctrlU);
    await t.waitFor("› Zoo");
    await t.press(KEY.enter);
    await t.waitFor("into Zoo");
    expect(disk((store) => store.list()[0]!.notebook?.path)).toBe("Zoo");
  });
});

describe("the Library's drawing", () => {
  const deep = { Work: [], "Work/Clients": [], "Work/Clients/Northwind Trading": [], "Work/Clients/Northwind Trading/Invoices": [], "Work/Clients/Northwind Trading/Invoices/2026": [], "Work/Clients/Northwind Trading/Invoices/2026/Q4": ["n00001"], "🧪 実験ノートの長い名前": [], Same: [], "Work/Same": [] };

  it.each([[80, 24], [100, 30], [120, 40], [60, 24]] as const)("%i×%i: every row fits, deeper ones step in or say there's more, and counts line up", async (columns, rows) => {
    const { t } = await open([note(1, ["work/api", "日本語"]), note(2)], { notebooks: deep, columns, rows });
    await t.press(KEY.left);
    await t.waitFor("Tags ─");
    for (const row of t.screen().replace(/\n$/, "").split("\n")) expect(displayWidth(row)).toBeLessThanOrEqual(columns);
    const drawn = t.screen().split("\n").slice(2).map((row) => row.split("│")[0]!.trimEnd());
    const chain = ["Work", "Clients", "North", "Inv", "2026", "Q4"].map((name) => drawn.find((row) => row.includes(name))!);
    const starts = chain.map((row, i) => [row.search(/[…▾▸]/), row.search(["Work", "Clients", "North", "Inv", "2026", "Q4"].map((name) => new RegExp(name))[i]!)] as const);
    for (let i = 1; i < chain.length; i++) expect(starts[i]![1] > starts[i - 1]![1] || /^ *…/.test(chain[i]!), chain.join("\n")).toBe(true);
    const ends = new Set(drawn.filter((row) => / \d+$/.test(row)).map((row) => displayWidth(row)));
    expect(ends.size).toBe(1);
  });

  it("names the chosen place over its notes, by the end of a long path", async () => {
    const { t } = await open([note(1, ["work/api"])], { notebooks: deep });
    await t.press(KEY.left);
    // Five lists, Same, Work, and the four notebooks between Work and Q4.
    for (let i = 0; i < 11; i++) await t.press("j");
    await t.waitFor(/Notes · …\/.*Q4 +1\/1/);
    await t.press("g");
    await t.waitFor(/Notes +1\/1/);
  });

  it("keeps the chosen rows in view over a list of choices", async () => {
    const books = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`Book ${String(i).padStart(2, "0")}`, [] as string[]]));
    const { t } = await open(Array.from({ length: 30 }, (_, i) => note(i + 1)), { notebooks: books, columns: 80, rows: 16 });
    await t.press("G");
    await t.waitFor("› Title 30");
    await t.press(KEY.left, "G", KEY.right);
    await t.press("h", "g", "l", "G", "m");
    await t.waitFor("Move Title 30 into:");
    expect(t.screen()).toContain("› Title 30");
  });
});
