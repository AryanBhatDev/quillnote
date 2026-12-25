import { chmod, mkdir, mkdtemp, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { App, type Host, type TextArea } from "../src/app/app.js";
import { rescue } from "../src/app/rescue.js";
import { QuillError } from "../src/errors.js";
import type { Note, NoteSummary } from "../src/note.js";
import { openNotes } from "../src/store/notes.js";
import { saveOrCopy } from "../src/store/save.js";
import type { Saver } from "../src/store/saver.js";
import { seed, tempDir } from "./helpers.js";
import { KEY, terminal } from "./terminal.js";

const note = (n: number): Note => {
  const at = new Date(Date.UTC(2026, 0, 1) - n * 60_000).toISOString();
  return { id: `n0000${n}`, title: `Title ${n}`, body: `Text of ${n}`, tags: [], createdAt: at, updatedAt: at };
};

/** The app without a screen, with a disk that can be full and saves that can be held up. */
async function start(count = 3) {
  const dir = await tempDir();
  seed(dir, Array.from({ length: count }, (_, i) => note(i + 1)));
  const store = openNotes(dir);
  const disk = { full: false, hold: undefined as Promise<void> | undefined };
  const saver: Saver = {
    async save(from, changes) {
      await disk.hold;
      if (disk.full) throw new QuillError("The disk is full.", "Make some room.");
      const { note, conflict } = saveOrCopy(store, from, changes);
      return { id: note.id, revision: note.revision, updatedAt: note.updatedAt, ...(conflict ? { conflict } : {}) };
    },
    clean: async () => 0,
    close: async () => {},
  };
  const files: { id: string; body: string }[] = [];
  const copied: string[] = [];
  const quit = vi.fn();
  const host: Host = {
    askForNote: () => Promise.reject(new Error("not asked")),
    confirmDelete: async (_: NoteSummary) => true,
    confirmForever: async () => true,
    edit: () => Promise.reject(new Error("not asked")),
    search: () => () => {},
        copy: async (text) => void copied.push(text),
    readClipboard: () => undefined,
    rescue: async ({ id, body }) => (files.push({ id, body }), `/kept/${id}.md`),
    quit,
  };
  const app = new App(store, saver, host, undefined, { columns: 100, rows: 30 });
  onTestFinished(() => {
    app.close();
    store.close();
  });
  let text = { plainText: "" } as TextArea;
  let title = { plainText: "" } as TextArea;
  const area = (plainText: string) => ({ plainText, onEdit: undefined, focus() {} }) as unknown as TextArea;
  /** Puts the text area on screen for the note selected. */
  const edit = () => {
    app.startEditing();
    text = area(app.editing!.note.body);
    title = area(app.editing!.note.title);
    app.attach(text, title, area(""));
  };
  const type = (to: string) => (Object.assign(text, { plainText: to }), text.onEdit!());
  const retitle = (to: string) => (Object.assign(title, { plainText: to }), title.onEdit!());
  const state = (is: string) => expect.poll(() => app.session?.state).toBe(is);
  /** Edits the selected note so that it can't be saved, and leaves it. */
  const leaveUnsaved = async (to: string) => {
    disk.full = true;
    edit();
    type(to);
    app.stopEditing();
    await state("failed");
  };
  const onDisk = () => Object.fromEntries([...store.each()].map(({ id, body }) => [id, body]));
  return { app, host, disk, files, copied, quit, edit, type, retitle, state, leaveUnsaved, onDisk };
}

describe("a note whose save failed", () => {
  it("is saved once it can be, after moving to other notes and leaving those unsaved too", async () => {
    const { app, disk, leaveUnsaved, onDisk } = await start();
    await leaveUnsaved("mine 1");
    app.focusOn("notes");
    app.move(1);
    await leaveUnsaved("mine 2");
    expect(app.unsaved.map(({ id }) => id)).toEqual(["n00001", "n00002"]);
    app.focusOn("notes");
    app.move(-1);
    expect(app.opened).toMatchObject({ id: "n00001", body: "mine 1" });
    disk.full = false;
    await expect.poll(onDisk, { timeout: 8000 }).toMatchObject({ n00001: "mine 1", n00002: "mine 2" });
    await expect.poll(() => app.unsaved).toEqual([]);
  });

  it("can still be copied", async () => {
    const { app, copied, leaveUnsaved } = await start();
    await leaveUnsaved("mine");
    await app.copyNote();
    expect(copied).toEqual(["mine"]);
  });

  it("is edited again with its unsaved text", async () => {
    const { app, edit, leaveUnsaved } = await start();
    await leaveUnsaved("mine");
    edit();
    expect(app.editing!.note.body).toBe("mine");
  });

  it("keeps the place in another note when it's saved at last", async () => {
    const { app, disk, leaveUnsaved, onDisk } = await start();
    await leaveUnsaved("mine");
    app.focusOn("notes");
    app.move(1);
    app.measured(500);
    app.scrollNote(40);
    disk.full = false;
    await expect.poll(onDisk, { timeout: 8000 }).toMatchObject({ n00001: "mine" });
    await expect.poll(() => app.unsaved).toEqual([]);
    expect(app).toMatchObject({ scroll: 40, selectedNote: { id: "n00002" } });
  });

  it("isn't deleted, and keeps its text, when the user doesn't confirm", async () => {
    const { app, host, quit, files, leaveUnsaved } = await start();
    await leaveUnsaved("mine");
    host.confirmDelete = async () => false;
    await app.deleteNote();
    await app.quit();
    await app.quit();
    expect(quit).toHaveBeenCalled();
    expect(files).toEqual([{ id: "n00001", body: "mine" }]);
  });

  it("is in Trash with its newest text when it's deleted, also when a save was under way", async () => {
    const { app, disk, edit, type, onDisk, quit } = await start();
    const { promise, resolve } = Promise.withResolvers<void>();
    disk.hold = promise;
    edit();
    type("mine");
    app.stopEditing();
    const deleted = app.deleteNote();
    setTimeout(resolve, 50);
    await deleted;
    await new Promise((resolve) => setTimeout(resolve, 100));
    await app.quit();
    expect(quit).toHaveBeenCalledWith([]);
    expect(Object.keys(onDisk()).sort()).toEqual(["n00002", "n00003"]);
    await app.undoDelete();
    expect(onDisk()).toMatchObject({ n00001: "mine" });
    expect(app.selectedNote?.id).toBe("n00001");
  });

  it("goes to Trash with what was typed a moment ago", async () => {
    const { app, edit, type, onDisk } = await start();
    edit();
    type("typed last");
    app.leaveField();
    await app.deleteNote();
    expect(Object.keys(onDisk()).sort()).toEqual(["n00002", "n00003"]);
    await app.undoDelete();
    expect(onDisk()).toMatchObject({ n00001: "typed last" });
  });

  it("goes to Trash with its text in a file when it still can't be saved, and stays when that fails too", async () => {
    const { app, host, disk, files, leaveUnsaved, onDisk } = await start();
    await leaveUnsaved("mine");
    const { rescue } = host;
    host.rescue = () => Promise.reject(new QuillError("No room.", "Make some."));
    await app.deleteNote();
    expect(app.message).toMatchObject({ kind: "error", text: "No room." });
    expect(app.unsaved.map(({ id }) => id)).toEqual(["n00001"]);
    expect(Object.keys(onDisk())).toContain("n00001");
    host.rescue = rescue;
    await app.deleteNote();
    expect(files).toEqual([{ id: "n00001", body: "mine" }]);
    expect(app.message).toMatchObject({ kind: "files", files: ["/kept/n00001.md"] });
    disk.full = false;
    await new Promise((resolve) => setTimeout(resolve, 3300));
    // No late save brings it back as a copy.
    expect(Object.keys(onDisk()).sort()).toEqual(["n00002", "n00003"]);
    await app.undoDelete();
    expect(onDisk()).toMatchObject({ n00001: "Text of 1" });
  });
});

describe("quitting with text that can't be saved", () => {
  it("says how many notes it is, then puts each into a file", async () => {
    const { app, files, quit, leaveUnsaved } = await start();
    await leaveUnsaved("mine 1");
    app.focusOn("notes");
    app.move(1);
    await leaveUnsaved("mine 2");
    await app.quit();
    expect(app.message).toMatchObject({ text: "2 notes aren't saved: The disk is full." });
    await app.quit();
    expect(files.map(({ body }) => body)).toEqual(["mine 1", "mine 2"]);
    expect(quit).toHaveBeenCalledWith(["/kept/n00001.md", "/kept/n00002.md"]);
  });

  it("keeps the others when one file can't be written, and what's typed after that", async () => {
    const { app, host, files, quit, edit, type, leaveUnsaved, onDisk, disk } = await start();
    await leaveUnsaved("mine 1");
    app.focusOn("notes");
    app.move(1);
    await leaveUnsaved("mine 2");
    edit();
    const write = host.rescue;
    host.rescue = (note) => (note.id === "n00001" ? Promise.reject(new Error("no room")) : write(note));
    await app.quit();
    await app.quit();
    expect(quit).not.toHaveBeenCalled();
    expect(app.message).toMatchObject({ kind: "error" });
    expect(files).toEqual([{ id: "n00002", body: "mine 2" }]);
    // The app is still open, so the text goes on being saved.
    type("mine 2 and more");
    // However it ends, what can be kept is, and the rest is told.
    const { files: kept, failure } = await app.finish();
    expect(files.at(-1)).toEqual({ id: "n00002", body: "mine 2 and more" });
    expect(kept).toContain("/kept/n00002.md");
    expect(String(failure)).toContain("no room");
    expect(onDisk()).toMatchObject({ n00001: "Text of 1" });
    disk.full = false;
  });
});

describe("the list while a title is edited", () => {
  it("shows the new title once it's saved, in the same place", async () => {
    const { app, edit, retitle, type, state } = await start();
    app.focusOn("notes");
    app.move(1);
    edit();
    const before = app.listed;
    type("more");
    await state("saved");
    expect(app.listed).toBe(before);
    retitle("Renamed");
    expect(app.listed[1]!.title).toBe("Title 2");
    await state("saved");
    expect(app.listed.map(({ title }) => title)).toEqual(["Title 1", "Renamed", "Title 3"]);
    app.stopEditing();
    await expect.poll(() => app.listed.map(({ title }) => title)).toEqual(["Renamed", "Title 1", "Title 3"]);
    expect(app.selectedNote?.title).toBe("Renamed");
  });
});

it("leaving an unsaved note says so on every pane, with the keys, until it's saved", async () => {
  const dir = await tempDir();
  seed(dir, [note(1), note(2)]);
  const t = await terminal([], { columns: 80, rows: 24, env: { NOTE_DIR: dir } });
  await t.waitFor("q quit");
  const files = (await readdir(dir)).map((name) => join(dir, name));
  for (const file of files) await chmod(file, 0o444);
  await chmod(dir, 0o555);
  try {
    await t.press("e", ..."kept ");
    await t.waitFor("✗ not saved");
    await t.press(KEY.escape);
    await t.waitFor("✗ Title 1 isn't saved: Can't write to");
    expect(t.screen()).toContain("q quit");
    await t.press("h", "j");
    await t.waitFor("› Title 2");
    expect(t.screen()).toContain("✗ Title 1 isn't saved: Can't write to");
  } finally {
    await chmod(dir, 0o755);
    for (const file of files) await chmod(file, 0o644);
  }
  await vi.waitUntil(() => !t.screen().includes("isn't saved"), { timeout: 8000 });
  await t.press("q");
  expect((await t.result).stderr).toBe("");
});

describe.each([[80, 24], [120, 40]] as const)("the reminder of rescue files, %i×%i", (columns, rows) => {
  const paths = async (count: number, deep: number) => {
    let home = await tempDir();
    for (let i = 0; i < deep; i++) home = join(home, `${i}`.repeat(100));
    const folder = join(home, "unsaved");
    await mkdir(folder, { recursive: true });
    const files: string[] = [];
    for (let i = 0; i < count; i++) files.push(join(await mkdtemp(join(folder, "quill-unsaved-")), `n0000${i}.md`));
    for (const file of files) await writeFile(file, "mine");
    const dir = await tempDir();
    seed(dir, [note(1)]);
    const t = await terminal([], { columns, rows, env: { NOTE_DIR: dir, TMPDIR: folder } });
    return { t, files };
  };
  const flat = (screen: string) => screen.replace(/\s+/g, "");

  it("has every path, whole, when there are several", async () => {
    const { t, files } = await paths(3, 0);
    await t.waitFor("Unsaved changes are in these 3 files until you delete them:");
    for (const file of files) expect(flat(t.screen())).toContain(file);
    await t.press("j");
    await t.waitFor("q quit");
    expect(t.screen()).not.toContain("Unsaved");
    await t.press("q");
    await t.result;
  });

  it("has a very long path whole", async () => {
    const { t, files } = await paths(1, 5);
    await t.waitFor("Unsaved changes are in this file until you delete it:");
    expect(flat(t.screen())).toContain(files[0]);
    await t.press("j", "q");
    await t.result;
  });
});

describe("a save that never ends", () => {
  /** A note with a save that the disk doesn't answer, once it has taken too long. */
  const stuck = async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const started = await start();
    const { promise, resolve } = Promise.withResolvers<void>();
    started.disk.hold = promise;
    started.edit();
    started.type("mine");
    await vi.advanceTimersByTimeAsync(5000);
    expect(started.app.session?.state).toBe("pending");
    await vi.advanceTimersByTimeAsync(10_000);
    return { ...started, answer: resolve };
  };

  it("is said to be unsaved, and saved once if the answer comes after all", async () => {
    const { app, answer, onDisk } = await stuck();
    expect(app.session?.state).toBe("failed");
    expect(app.session?.problem?.message).toContain("long");
    answer();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(app.session?.state).toBe("saved");
    expect(onDisk()).toEqual({ n00001: "mine", n00002: "Text of 2", n00003: "Text of 3" });
  });

  it("doesn't keep the user from quitting, with the text in a file", async () => {
    const { app, files, quit } = await stuck();
    await app.quit();
    expect(quit).not.toHaveBeenCalled();
    await app.quit();
    expect(quit).toHaveBeenCalledWith(["/kept/n00001.md"]);
    expect(files).toEqual([{ id: "n00001", body: "mine" }]);
  });

  it("doesn't hold up a signal, and keeps the text", async () => {
    const { app, files } = await stuck();
    expect(await app.finish()).toEqual({ files: ["/kept/n00001.md"] });
    expect(files).toEqual([{ id: "n00001", body: "mine" }]);
  });

  it("keeps its note from being deleted, or the save would bring it back", async () => {
    const { app, onDisk } = await stuck();
    app.stopEditing();
    await app.deleteNote();
    expect(app.message).toMatchObject({ kind: "error" });
    expect(onDisk()).toHaveProperty("n00001");
  });
});

it("saves what's typed while quill is ending", async () => {
  const { app, disk, edit, type, onDisk } = await start();
  const { promise, resolve } = Promise.withResolvers<void>();
  disk.hold = promise;
  edit();
  type("first");
  const finished = app.finish();
  await new Promise((resolve) => setTimeout(resolve, 20));
  type("first and more");
  resolve();
  expect(await finished).toEqual({ files: [] });
  expect(onDisk()).toMatchObject({ n00001: "first and more" });
});

it("puts a rescue file into the home folder before the temporary one, which the system empties", async () => {
  const [home, temporary] = [await tempDir(), await tempDir()];
  await writeFile(join(home, "config"), "a file, so no folder can be made in it");
  const file = await rescue({ HOME: home, TMPDIR: temporary, XDG_CONFIG_HOME: join(home, "config") }, { ...note(1), revision: 1, notebook: null, favorite: false, pinned: false, archivedAt: null });
  expect(file.startsWith(home)).toBe(true);
  expect((await stat(file)).mode & 0o077).toBe(0);
  expect((await stat(dirname(file))).mode & 0o077).toBe(0);
});
