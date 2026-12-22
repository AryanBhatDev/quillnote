import { describe, expect, it } from "vitest";
import type { Note } from "../src/note.js";
import { openNotes, type Notes } from "../src/store/notes.js";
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
  return { t, disk };
}
type App = Awaited<ReturnType<typeof open>>["t"];
/** A pane's rows, without the selection's mark. */
const pane = (t: App, index: number) => t.screen().split("\n").slice(2, -4).map((row) => (row.split("│")[index] ?? "").slice(index === 0 ? 1 : 0).replace("›", " ").trimEnd()).filter((row) => row.trim());
const left = (t: App) => pane(t, 0).map((row) => row.slice(2).replace(/ +(?=\S+$)/, " "));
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
    expect(left(t)).toEqual(["All notes 4", "Recent 4", "Favorites 2", "Archive 1", "  Fun 0", "▾ Job 2", "    Deep 1", "  #home 1", "▸ #work 2"]);
    // Pinned first, and nothing archived.
    expect(titles(t)).toEqual(["Title 5", "Title 1", "Title 2", "Title 3"]);
    await t.press(KEY.left, "j");
    expect(titles(t)).toEqual(["Title 1", "Title 2", "Title 3", "Title 5"]);
    await t.press("j");
    expect(titles(t)).toEqual(["Title 2", "Title 3"]);
    await t.press("j");
    expect(titles(t)).toEqual(["Title 4"]);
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
    await t.press(KEY.left, "j", "j", "j", "j", " ");
    expect(left(t).slice(4)).toEqual(["▸ Job 1", "  Zoo 0"]);
    expect(t.screen()).toContain("space unfold");
    await t.press("j");
    expect(titles(t)).toEqual([]);
    await t.press("k", " ");
    expect(left(t).slice(4)).toEqual(["▾ Job 1", "  ▾ Deep 1", "      Deeper 0", "  Zoo 0"]);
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
    await t.press(KEY.left, "j", "j", "j", "j", "N");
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
    await t.waitFor("Choose a notebook in the left pane first.");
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
