import { expect, it, onTestFinished } from "vitest";
import { App, type Host, type TextArea } from "../src/app/app.js";
import { openNotes } from "../src/store/notes.js";
import type { Saver } from "../src/store/saver.js";
import type { Results } from "../src/store/searcher.js";
import { seed, tempDir } from "./helpers.js";

/** The app with searches that are only answered when the test says so. */
async function start() {
  const dir = await tempDir();
  seed(dir, Array.from({ length: 6 }, (_, i) => {
    const time = new Date(Date.UTC(2026, 5, 6 - i)).toISOString();
    return { id: `note0${i}`, title: `Milk ${i}`, body: "", tags: [], createdAt: time, updatedAt: time };
  }));
  const store = openNotes(dir);
  let pending: (() => void) | undefined;
  const host = {
    confirmDelete: async () => true,
    search(query: string, _: number | undefined, found: (results: Results) => void) {
      const mine = () => found({ hits: store.search(query), more: false });
      pending = mine;
      return () => void (pending === mine && (pending = undefined));
    },
  } as unknown as Host;
  const saver: Saver = { save: () => Promise.reject(new Error("not asked")), clean: async () => 0, close: async () => {} };
  const app = new App(store, saver, host, undefined, { columns: 100, rows: 30 });
  onTestFinished(() => {
    app.close();
    store.close();
  });
  const answer = () => pending?.();
  const search = (query: string) => {
    app.startSearch();
    app.setQuery(query);
  };
  return { app, answer, search };
}

it("stays on the next note after a delete in the matches, also once the new ones are in", async () => {
  const { app, answer, search } = await start();
  search("milk");
  answer();
  app.finishSearch();
  app.move(3);
  expect(app.selectedNote?.title).toBe("Milk 3");
  await app.deleteNote();
  expect(app.selectedNote?.title).toBe("Milk 4");
  answer();
  expect(app.selectedNote?.title).toBe("Milk 4");
});

it("keeps the note someone moved to while the matches were on their way, and starts at the best one otherwise", async () => {
  const { app, answer, search } = await start();
  search("mil");
  answer();
  app.move(2);
  app.setQuery("milk");
  answer();
  expect(app.selectedNote?.title).toBe("Milk 0");
  app.setQuery("mil");
  app.finishSearch();
  app.move(2);
  answer();
  expect(app.selectedNote?.title).toBe("Milk 2");
});

it("keeps the note that's being edited selected when an answer comes late, even if it doesn't match", async () => {
  const { app, answer, search } = await start();
  search("milk");
  answer();
  app.move(2);
  app.setQuery("milk 4");
  app.finishSearch();
  app.move(2);
  const { id } = app.selectedNote!;
  app.startEditing();
  const area = (plainText: string) => ({ plainText, focus() {} }) as unknown as TextArea;
  app.attach(area(""), area(app.editing!.note.title), area(""));
  answer();
  expect(app.selectedNote?.id).toBe(id);
  app.stopEditing();
  expect(app.selectedNote?.id).toBe(id);
});
